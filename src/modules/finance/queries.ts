import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  appUsers,
  branches,
  chargeWaivers,
  classSections,
  feeCategories,
  feePlanItems,
  feePlans,
  paymentAllocations,
  payments,
  studentCharges,
  students,
  terms,
  type ChargeStatus,
  type PaymentStatus,
  type WaiverStatus,
} from "@/src/shared/db/schema";
import { institution } from "@/src/shared/config";
import type { Access, BranchScope } from "@/src/modules/identity/rbac/policy";
import {
  canApproveWaivers,
  canManageCharges,
  canRecordPayments,
  canReversePayments,
  canViewFinance,
  chargeFigures,
  financeScope,
  toCents,
} from "./rules";
import { paidByCharge } from "./charges";
import { isUuid } from "./setup";

const inScope = (scope: BranchScope, col: Parameters<typeof eq>[0]) => (scope === "all" ? undefined : inArray(col, [...scope]));
const empty = (scope: BranchScope) => scope !== "all" && scope.length === 0;

/** Branches the viewer may pick in finance filters and forms. */
export async function listFinanceBranches(access: Access) {
  const scope = financeScope(access);
  if (empty(scope)) return [];
  const rows = await db
    .select({ id: branches.id, name: branches.name, code: branches.code, status: branches.status })
    .from(branches)
    .where(and(inArray(branches.status, ["ACTIVE", "SUSPENDED"]), inScope(scope, branches.id)))
    .orderBy(asc(branches.name))
    .limit(500);
  return rows.map((b) => ({ ...b, canManage: canManageCharges(access, b) }));
}

/* ------------------------------------------------------------------ */
/* Fee setup                                                          */
/* ------------------------------------------------------------------ */

export async function listFeeCategories(opts: { activeOnly?: boolean } = {}) {
  return db
    .select({
      id: feeCategories.id,
      code: feeCategories.code,
      name: feeCategories.name,
      isActive: feeCategories.isActive,
      charges: sql<number>`(select count(*)::int from ${studentCharges} c where c.fee_category_id = "fee_categories"."id")`,
    })
    .from(feeCategories)
    .where(opts.activeOnly ? eq(feeCategories.isActive, true) : undefined)
    .orderBy(asc(feeCategories.code))
    .limit(500);
}

export async function listFeePlans(access: Access, f: { branchId?: string; yearId?: string } = {}) {
  const scope = financeScope(access);
  if (empty(scope)) return [];
  return db
    .select({
      id: feePlans.id,
      name: feePlans.name,
      branchId: branches.id,
      branchName: branches.name,
      termName: terms.name,
      yearName: academicYears.name,
      items: sql<number>`(select count(*)::int from ${feePlanItems} i where i.plan_id = "fee_plans"."id")`,
      total: sql<string>`(select coalesce(sum(i.amount), 0)::text from ${feePlanItems} i where i.plan_id = "fee_plans"."id")`,
      charges: sql<number>`(select count(*)::int from ${studentCharges} c join ${feePlanItems} i on i.id = c.fee_plan_item_id where i.plan_id = "fee_plans"."id")`,
    })
    .from(feePlans)
    .innerJoin(branches, eq(branches.id, feePlans.branchId))
    .innerJoin(terms, eq(terms.id, feePlans.termId))
    .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
    .where(
      and(
        inScope(scope, feePlans.branchId),
        f.branchId && isUuid(f.branchId) ? eq(feePlans.branchId, f.branchId) : undefined,
        f.yearId && isUuid(f.yearId) ? eq(terms.academicYearId, f.yearId) : undefined,
      ),
    )
    .orderBy(desc(terms.startsOn), asc(branches.name), asc(feePlans.name))
    .limit(500);
}

export async function getFeePlan(access: Access, planId: string) {
  if (!isUuid(planId)) return null;
  const [row] = await db
    .select({
      plan: feePlans,
      branch: { id: branches.id, name: branches.name, code: branches.code, status: branches.status },
      term: { id: terms.id, name: terms.name, startsOn: terms.startsOn, endsOn: terms.endsOn },
      year: { id: academicYears.id, name: academicYears.name, status: academicYears.status },
    })
    .from(feePlans)
    .innerJoin(branches, eq(branches.id, feePlans.branchId))
    .innerJoin(terms, eq(terms.id, feePlans.termId))
    .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
    .where(eq(feePlans.id, planId));
  if (!row || !canViewFinance(access, row.branch.id)) return null;
  const [items, classes] = await Promise.all([
    db
      .select({
        id: feePlanItems.id,
        categoryCode: feeCategories.code,
        categoryName: feeCategories.name,
        amount: feePlanItems.amount,
        dueDate: feePlanItems.dueDate,
        charges: sql<number>`(select count(*)::int from ${studentCharges} c where c.fee_plan_item_id = "fee_plan_items"."id")`,
      })
      .from(feePlanItems)
      .innerJoin(feeCategories, eq(feeCategories.id, feePlanItems.feeCategoryId))
      .where(eq(feePlanItems.planId, planId))
      .orderBy(asc(feeCategories.code)),
    db
      .select({
        id: classSections.id,
        name: classSections.name,
        charged: sql<number>`(select count(distinct c.student_id)::int from ${studentCharges} c join ${feePlanItems} i on i.id = c.fee_plan_item_id
          join "student_enrollments" e on e.student_id = c.student_id and e.class_section_id = "class_sections"."id"
          where i.plan_id = ${planId})`,
      })
      .from(classSections)
      .where(and(eq(classSections.branchId, row.branch.id), eq(classSections.academicYearId, row.year.id)))
      .orderBy(asc(classSections.name)),
  ]);
  return {
    ...row,
    items: items.map((i) => ({ ...i, amountCents: toCents(i.amount) })),
    totalCents: items.reduce((t, i) => t + toCents(i.amount), 0),
    classes,
    canManage: row.year.status !== "CLOSED" && canManageCharges(access, row.branch),
  };
}

/* ------------------------------------------------------------------ */
/* Student statement                                                  */
/* ------------------------------------------------------------------ */

export type StatementCharge = {
  id: string;
  description: string;
  categoryCode: string;
  branchCode: string;
  dueDate: string | null;
  status: ChargeStatus;
  amount: number;
  discount: number;
  discountReason: string | null;
  waived: number;
  paid: number;
  net: number;
  balance: number;
  cancelReason: string | null;
  createdAt: Date;
  waivers: { id: string; amount: number; reason: string; status: WaiverStatus; requestedBy: string | null; requestedByName: string | null; decisionNote: string | null }[];
  /** May discount, cancel or ask for a waiver (charge's branch). */
  canManage: boolean;
  canApprove: boolean;
};
export type StatementPayment = {
  id: string;
  receiptNumber: string;
  amount: number;
  method: string;
  reference: string | null;
  receivedAt: Date;
  receivedByName: string | null;
  status: PaymentStatus;
  reversalReason: string | null;
  allocations: { chargeId: string; amount: number }[];
  canReverse: boolean;
};

export async function studentStatement(access: Access, studentId: string) {
  if (!isUuid(studentId)) return null;
  const [s] = await db
    .select({
      id: students.id,
      fullName: students.fullName,
      studentNumber: students.studentNumber,
      status: students.status,
      branch: { id: branches.id, name: branches.name, code: branches.code, status: branches.status },
    })
    .from(students)
    .innerJoin(branches, eq(branches.id, students.branchId))
    .where(eq(students.id, studentId));
  if (!s || !canViewFinance(access, s.branch.id)) return null;
  const scope = financeScope(access);
  const requester = alias(appUsers, "requester");
  const receiver = alias(appUsers, "receiver");

  const [chargeRows, paymentRows] = await Promise.all([
    db
      .select({ c: studentCharges, categoryCode: feeCategories.code, categoryName: feeCategories.name, branchCode: branches.code, branchStatus: branches.status })
      .from(studentCharges)
      .innerJoin(feeCategories, eq(feeCategories.id, studentCharges.feeCategoryId))
      .innerJoin(branches, eq(branches.id, studentCharges.branchId))
      .where(and(eq(studentCharges.studentId, studentId), inScope(scope, studentCharges.branchId)))
      .orderBy(sql`${studentCharges.dueDate} asc nulls last`, asc(studentCharges.createdAt)),
    db
      .select({ p: payments, receivedByName: receiver.fullName, branchStatus: branches.status })
      .from(payments)
      .innerJoin(branches, eq(branches.id, payments.branchId))
      .leftJoin(receiver, eq(receiver.id, payments.receivedBy))
      .where(and(eq(payments.studentId, studentId), inScope(scope, payments.branchId)))
      .orderBy(desc(payments.receivedAt)),
  ]);
  const chargeIds = chargeRows.map((r) => r.c.id);
  const paymentIds = paymentRows.map((r) => r.p.id);
  const [paid, waivers, allocs] = await Promise.all([
    paidByCharge(db, chargeIds),
    chargeIds.length
      ? db
          .select({ w: chargeWaivers, requestedByName: requester.fullName })
          .from(chargeWaivers)
          .leftJoin(requester, eq(requester.id, chargeWaivers.requestedBy))
          .where(inArray(chargeWaivers.chargeId, chargeIds))
          .orderBy(desc(chargeWaivers.requestedAt))
      : Promise.resolve([]),
    paymentIds.length ? db.select().from(paymentAllocations).where(inArray(paymentAllocations.paymentId, paymentIds)) : Promise.resolve([]),
  ]);

  const charges: StatementCharge[] = chargeRows.map(({ c, categoryCode, categoryName, branchCode, branchStatus }) => {
    const figures = { amount: toCents(c.amount), discount: toCents(c.discount), waived: toCents(c.waived), paid: paid.get(c.id) ?? 0 };
    const { net, balance } = chargeFigures(figures);
    const b = { id: c.branchId, status: branchStatus };
    return {
      id: c.id,
      description: c.description ?? categoryName,
      categoryCode,
      branchCode,
      dueDate: c.dueDate,
      status: c.status,
      ...figures,
      net: c.status === "CANCELLED" ? 0 : net,
      balance: c.status === "CANCELLED" ? 0 : balance,
      discountReason: c.discountReason,
      cancelReason: c.cancelReason,
      createdAt: c.createdAt,
      waivers: waivers
        .filter((w) => w.w.chargeId === c.id)
        .map(({ w, requestedByName }) => ({ id: w.id, amount: toCents(w.amount), reason: w.reason, status: w.status, requestedBy: w.requestedBy, requestedByName, decisionNote: w.decisionNote })),
      canManage: canManageCharges(access, b),
      canApprove: canApproveWaivers(access, b),
    };
  });
  const pays: StatementPayment[] = paymentRows.map(({ p, receivedByName, branchStatus }) => ({
    id: p.id,
    receiptNumber: p.receiptNumber,
    amount: toCents(p.amount),
    method: p.method,
    reference: p.reference,
    receivedAt: p.receivedAt,
    receivedByName,
    status: p.status,
    reversalReason: p.reversalReason,
    allocations: allocs.filter((a) => a.paymentId === p.id).map((a) => ({ chargeId: a.chargeId, amount: toCents(a.amount) })),
    canReverse: p.status === "POSTED" && canReversePayments(access, { id: p.branchId, status: branchStatus }),
  }));
  const live = charges.filter((c) => c.status !== "CANCELLED");
  return {
    student: s,
    currency: institution.currency,
    charges,
    payments: pays,
    totals: {
      charged: live.reduce((t, c) => t + c.net, 0),
      paid: pays.filter((p) => p.status === "POSTED").reduce((t, p) => t + p.amount, 0),
      balance: live.reduce((t, c) => t + c.balance, 0),
      /** Open in the student's current branch: what a payment there can settle. */
      payable: live.filter((c) => c.branchCode === s.branch.code).reduce((t, c) => t + c.balance, 0),
    },
    canAddCharge: canManageCharges(access, s.branch),
    canRecordPayment: canRecordPayments(access, s.branch),
  };
}
export type Statement = NonNullable<Awaited<ReturnType<typeof studentStatement>>>;

/** Totals for the student page card. */
export async function studentBalance(access: Access, studentId: string, branchId: string) {
  if (!canViewFinance(access, branchId)) return null;
  const st = await studentStatement(access, studentId);
  return st ? { ...st.totals, currency: st.currency, charges: st.charges.length } : null;
}

/* ------------------------------------------------------------------ */
/* Lists                                                              */
/* ------------------------------------------------------------------ */

/** Students who still owe, biggest balance first. */
export async function listOutstanding(access: Access, f: { branchId?: string; q?: string } = {}) {
  const scope = financeScope(access);
  if (empty(scope)) return [];
  const q = f.q?.trim().slice(0, 100);
  const balance = sql<string>`sum(greatest(0, ${studentCharges.amount} - ${studentCharges.discount} - ${studentCharges.waived} - coalesce((
      select sum(pa.amount) from "payment_allocations" pa join "payments" p on p.id = pa.payment_id
      where pa.charge_id = "student_charges"."id" and p.status = 'POSTED'), 0)))::text`;
  const rows = await db
    .select({
      studentId: students.id,
      fullName: students.fullName,
      studentNumber: students.studentNumber,
      branchName: branches.name,
      charges: sql<number>`count(*)::int`,
      oldestDue: sql<string | null>`min(${studentCharges.dueDate})::text`,
      balance,
    })
    .from(studentCharges)
    .innerJoin(students, eq(students.id, studentCharges.studentId))
    .innerJoin(branches, eq(branches.id, studentCharges.branchId))
    .where(
      and(
        inArray(studentCharges.status, ["OPEN", "PARTIAL"]),
        inScope(scope, studentCharges.branchId),
        f.branchId && isUuid(f.branchId) ? eq(studentCharges.branchId, f.branchId) : undefined,
        q ? or(ilike(students.fullName, `%${q}%`), ilike(students.studentNumber, `%${q}%`)) : undefined,
      ),
    )
    .groupBy(students.id, students.fullName, students.studentNumber, branches.name)
    .orderBy(desc(balance))
    .limit(300);
  return rows.map((r) => ({ ...r, balanceCents: toCents(r.balance) }));
}

/** Find a student to open their statement (finance staff search). */
export async function searchFinanceStudents(access: Access, q: string) {
  const scope = financeScope(access);
  const term = q.trim().slice(0, 100);
  if (empty(scope) || term.length < 2) return [];
  return db
    .select({ id: students.id, fullName: students.fullName, studentNumber: students.studentNumber, status: students.status, branchName: branches.name })
    .from(students)
    .innerJoin(branches, eq(branches.id, students.branchId))
    .where(and(inScope(scope, students.branchId), or(ilike(students.fullName, `%${term}%`), ilike(students.studentNumber, `%${term}%`))))
    .orderBy(asc(students.fullName))
    .limit(20);
}

export async function listPayments(access: Access, f: { branchId?: string; from: string; to: string }) {
  const scope = financeScope(access);
  if (empty(scope)) return { rows: [], postedCents: 0, count: 0 };
  const receiver = alias(appUsers, "receiver");
  const rows = await db
    .select({
      id: payments.id,
      receiptNumber: payments.receiptNumber,
      amount: payments.amount,
      currency: payments.currency,
      method: payments.method,
      status: payments.status,
      receivedAt: payments.receivedAt,
      studentId: students.id,
      fullName: students.fullName,
      studentNumber: students.studentNumber,
      branchName: branches.name,
      receivedByName: receiver.fullName,
    })
    .from(payments)
    .innerJoin(students, eq(students.id, payments.studentId))
    .innerJoin(branches, eq(branches.id, payments.branchId))
    .leftJoin(receiver, eq(receiver.id, payments.receivedBy))
    .where(
      and(
        inScope(scope, payments.branchId),
        f.branchId && isUuid(f.branchId) ? eq(payments.branchId, f.branchId) : undefined,
        gte(payments.receivedAt, sql`${`${f.from}T00:00:00`}::timestamp at time zone ${institution.timeZone}`),
        lte(payments.receivedAt, sql`${`${f.to}T23:59:59.999`}::timestamp at time zone ${institution.timeZone}`),
      ),
    )
    .orderBy(desc(payments.receivedAt))
    .limit(500);
  const posted = rows.filter((r) => r.status === "POSTED");
  return { rows: rows.map((r) => ({ ...r, amountCents: toCents(r.amount) })), postedCents: posted.reduce((t, r) => t + toCents(r.amount), 0), count: posted.length };
}

export async function listWaivers(access: Access, f: { status?: WaiverStatus } = {}) {
  const scope = financeScope(access);
  if (empty(scope)) return [];
  const requester = alias(appUsers, "requester");
  const rows = await db
    .select({
      w: chargeWaivers,
      requestedByName: requester.fullName,
      description: studentCharges.description,
      chargeAmount: studentCharges.amount,
      studentId: students.id,
      fullName: students.fullName,
      studentNumber: students.studentNumber,
      branch: { id: branches.id, name: branches.name, status: branches.status },
    })
    .from(chargeWaivers)
    .innerJoin(studentCharges, eq(studentCharges.id, chargeWaivers.chargeId))
    .innerJoin(students, eq(students.id, studentCharges.studentId))
    .innerJoin(branches, eq(branches.id, chargeWaivers.branchId))
    .leftJoin(requester, eq(requester.id, chargeWaivers.requestedBy))
    .where(and(inScope(scope, chargeWaivers.branchId), f.status ? eq(chargeWaivers.status, f.status) : undefined))
    .orderBy(desc(chargeWaivers.requestedAt))
    .limit(300);
  return rows.map((r) => ({
    ...r,
    amountCents: toCents(r.w.amount),
    canDecide: r.w.status === "PENDING" && r.w.requestedBy !== access.user.id && canApproveWaivers(access, r.branch),
  }));
}

/** One receipt, for printing. */
export async function getReceipt(access: Access, paymentId: string) {
  if (!isUuid(paymentId)) return null;
  const receiver = alias(appUsers, "receiver");
  const [row] = await db
    .select({
      p: payments,
      receivedByName: receiver.fullName,
      student: { id: students.id, fullName: students.fullName, studentNumber: students.studentNumber },
      branch: { id: branches.id, name: branches.name, code: branches.code, address: branches.address },
    })
    .from(payments)
    .innerJoin(students, eq(students.id, payments.studentId))
    .innerJoin(branches, eq(branches.id, payments.branchId))
    .leftJoin(receiver, eq(receiver.id, payments.receivedBy))
    .where(eq(payments.id, paymentId));
  if (!row || !canViewFinance(access, row.branch.id)) return null;
  const lines = await db
    .select({ amount: paymentAllocations.amount, description: studentCharges.description, categoryName: feeCategories.name, dueDate: studentCharges.dueDate })
    .from(paymentAllocations)
    .innerJoin(studentCharges, eq(studentCharges.id, paymentAllocations.chargeId))
    .innerJoin(feeCategories, eq(feeCategories.id, studentCharges.feeCategoryId))
    .where(eq(paymentAllocations.paymentId, paymentId));
  return { ...row, amountCents: toCents(row.p.amount), lines: lines.map((l) => ({ ...l, amountCents: toCents(l.amount) })) };
}
