import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { branches, chargeWaivers, feeCategories, paymentAllocations, payments, studentCharges, students, terms } from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { institution } from "@/src/shared/config";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { canApproveWaivers, canManageCharges, canViewFinance, chargeFigures, chargeStatus, fmtMoney, fromCents, toCents } from "./rules";
import { fail, fieldFail, isUuid, money, optionalDay, type FinanceResult } from "./setup";

/**
 * Charges (FUNCTIONAL_REQUIREMENTS §7): one-off charges, discounts, cancellation, and
 * waivers, which need a second person with finance.waivers.approve. A charge's status
 * is recomputed from its figures inside every transaction that touches it.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = Tx | typeof db;
const NO_CHARGE = "This charge does not exist or is outside your access.";
const reasonOf = (v: string | undefined) => v?.trim().slice(0, 300) ?? "";

/** Paid so far per charge: allocations of POSTED payments only. */
export async function paidByCharge(ex: Exec, chargeIds: string[]): Promise<Map<string, number>> {
  if (!chargeIds.length) return new Map();
  const rows = await ex
    .select({ chargeId: paymentAllocations.chargeId, paid: sql<string>`sum(${paymentAllocations.amount})::text` })
    .from(paymentAllocations)
    .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
    .where(and(inArray(paymentAllocations.chargeId, chargeIds), eq(payments.status, "POSTED")))
    .groupBy(paymentAllocations.chargeId);
  return new Map(rows.map((r) => [r.chargeId, toCents(r.paid)]));
}

/** Brings stored statuses in line with the figures. */
export async function refreshCharges(tx: Tx, chargeIds: string[]) {
  if (!chargeIds.length) return;
  const rows = await tx.select().from(studentCharges).where(inArray(studentCharges.id, chargeIds));
  const paid = await paidByCharge(tx, chargeIds);
  for (const c of rows) {
    const status = chargeStatus({
      amount: toCents(c.amount),
      discount: toCents(c.discount),
      waived: toCents(c.waived),
      paid: paid.get(c.id) ?? 0,
      cancelled: c.status === "CANCELLED",
    });
    if (status !== c.status) await tx.update(studentCharges).set({ status }).where(eq(studentCharges.id, c.id));
  }
}

/** Locks a charge with its branch; checks the viewer may manage charges there. */
async function lockCharge(tx: Tx, access: Access, chargeId: string, need: "manage" | "approve" = "manage") {
  if (!isUuid(chargeId)) return { error: NO_CHARGE } as const;
  const [row] = await tx
    .select({ charge: studentCharges, branch: { id: branches.id, status: branches.status } })
    .from(studentCharges)
    .innerJoin(branches, eq(branches.id, studentCharges.branchId))
    .where(eq(studentCharges.id, chargeId))
    .for("update", { of: studentCharges });
  if (!row || !canViewFinance(access, row.branch.id)) return { error: NO_CHARGE } as const;
  const allowed = need === "approve" ? canApproveWaivers(access, row.branch) : canManageCharges(access, row.branch);
  if (!allowed) {
    return {
      error: row.branch.status !== "ACTIVE" ? "The branch is not active." : need === "approve" ? "Only people allowed to approve waivers can do this." : "You cannot change charges in this branch.",
    } as const;
  }
  const paid = (await paidByCharge(tx, [chargeId])).get(chargeId) ?? 0;
  const figures = { amount: toCents(row.charge.amount), discount: toCents(row.charge.discount), waived: toCents(row.charge.waived), paid };
  return { ...row, paid, figures, ...chargeFigures(figures) };
}

const audit = (tx: Tx, access: Access, c: { id: string; branchId: string; studentId: string }, action: string, metadata: Record<string, unknown>) =>
  recordAudit({ action, entityType: "student_charge", entityId: c.id, branchId: c.branchId, actorUserId: access.user.id, metadata: { studentId: c.studentId, ...metadata } }, tx);

/* ------------------------------------------------------------------ */
/* One-off charges                                                    */
/* ------------------------------------------------------------------ */

export async function addCharge(
  access: Access,
  studentId: string,
  input: { feeCategoryId: string; amount: string; dueDate: string; description: string; termId?: string },
): Promise<FinanceResult<{ chargeId: string }>> {
  if (!isUuid(studentId)) return fail("Student not found.");
  const amount = money(input.amount, "amount");
  if ("error" in amount) return amount.error!;
  const due = optionalDay.safeParse(input.dueDate);
  if (!due.success) return fieldFail("dueDate", "Use a valid date.");
  if (!isUuid(input.feeCategoryId)) return fieldFail("feeCategoryId", "Choose the fee category.");
  const description = input.description.trim().slice(0, 200);
  return db.transaction(async (tx) => {
    const [s] = await tx
      .select({ id: students.id, branchId: students.branchId, status: students.status, branchStatus: branches.status })
      .from(students)
      .innerJoin(branches, eq(branches.id, students.branchId))
      .where(eq(students.id, studentId))
      .for("share", { of: students });
    if (!s || !canViewFinance(access, s.branchId)) return fail("Student not found.");
    if (!canManageCharges(access, { id: s.branchId, status: s.branchStatus })) return fail("You cannot add charges in this branch.");
    const [cat] = await tx.select().from(feeCategories).where(eq(feeCategories.id, input.feeCategoryId));
    if (!cat || !cat.isActive) return fieldFail("feeCategoryId", "Choose an active fee category.");
    let termId: string | null = null;
    if (input.termId) {
      if (!isUuid(input.termId)) return fieldFail("termId", "Choose the term.");
      const [t] = await tx.select({ id: terms.id }).from(terms).where(eq(terms.id, input.termId));
      if (!t) return fieldFail("termId", "Choose the term.");
      termId = t.id;
    }
    const [c] = await tx
      .insert(studentCharges)
      .values({
        studentId: s.id,
        branchId: s.branchId,
        feeCategoryId: cat.id,
        amount: fromCents(amount.cents),
        currency: institution.currency,
        dueDate: due.data,
        description: description || cat.name,
        termId,
        createdBy: access.user.id,
      })
      .returning({ id: studentCharges.id });
    await audit(tx, access, { id: c!.id, branchId: s.branchId, studentId: s.id }, "charge.created", { category: cat.code, amount: fromCents(amount.cents) });
    return { ok: true, chargeId: c!.id } as const;
  });
}

/** Sets the discount on a charge (0 removes it). Can't go below what is already paid. */
export async function setDiscount(access: Access, chargeId: string, input: { amount: string; reason: string }): Promise<FinanceResult> {
  const amount = money(input.amount, "amount", { allowZero: true });
  if ("error" in amount) return amount.error!;
  const reason = reasonOf(input.reason);
  if (amount.cents > 0 && !reason) return fieldFail("reason", "Say why the discount is given.");
  return db.transaction(async (tx) => {
    const l = await lockCharge(tx, access, chargeId);
    if ("error" in l) return fail(l.error!);
    if (l.charge.status === "CANCELLED") return fail("This charge is cancelled.");
    const { amount: gross, waived, paid } = l.figures;
    if (amount.cents + waived > gross) return fieldFail("amount", `The discount can be at most ${fmtMoney(gross - waived, l.charge.currency)}.`);
    if (gross - waived - amount.cents < paid) return fieldFail("amount", `${fmtMoney(paid, l.charge.currency)} is already paid, so the discount can be at most ${fmtMoney(gross - waived - paid, l.charge.currency)}.`);
    const before = l.figures.discount;
    if (before === amount.cents) return { ok: true } as const;
    await tx.update(studentCharges).set({ discount: fromCents(amount.cents), discountReason: amount.cents ? reason : null }).where(eq(studentCharges.id, chargeId));
    await refreshCharges(tx, [chargeId]);
    await audit(tx, access, l.charge, "charge.discounted", { before: fromCents(before), after: fromCents(amount.cents), reason });
    return { ok: true } as const;
  });
}

/** Cancels a charge raised by mistake. Not possible once anything was paid on it. */
export async function cancelCharge(access: Access, chargeId: string, reason: string): Promise<FinanceResult> {
  const why = reasonOf(reason);
  if (!why) return fieldFail("reason", "Say why the charge is cancelled.");
  return db.transaction(async (tx) => {
    const l = await lockCharge(tx, access, chargeId);
    if ("error" in l) return fail(l.error!);
    if (l.charge.status === "CANCELLED") return fail("This charge is already cancelled.");
    if (l.paid > 0) return fail("Payments were made on this charge. Reverse them first, or give a discount instead.");
    const [pending] = await tx.select({ id: chargeWaivers.id }).from(chargeWaivers).where(and(eq(chargeWaivers.chargeId, chargeId), eq(chargeWaivers.status, "PENDING")));
    if (pending) return fail("A waiver for this charge is waiting for approval. Decide it first.");
    await tx
      .update(studentCharges)
      .set({ status: "CANCELLED", cancelledBy: access.user.id, cancelledAt: sql`now()`, cancelReason: why })
      .where(eq(studentCharges.id, chargeId));
    await audit(tx, access, l.charge, "charge.cancelled", { amount: l.charge.amount, reason: why });
    return { ok: true } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Waivers                                                            */
/* ------------------------------------------------------------------ */

export async function requestWaiver(access: Access, chargeId: string, input: { amount: string; reason: string }): Promise<FinanceResult<{ waiverId: string }>> {
  const amount = money(input.amount, "amount");
  if ("error" in amount) return amount.error!;
  const reason = input.reason.trim().slice(0, 500);
  if (!reason) return fieldFail("reason", "Say why the fee should be waived.");
  try {
    return await db.transaction(async (tx) => {
      const l = await lockCharge(tx, access, chargeId);
      if ("error" in l) return fail(l.error!);
      if (l.charge.status === "CANCELLED") return fail("This charge is cancelled.");
      if (l.balance === 0) return fail("Nothing is left to pay on this charge.");
      if (amount.cents > l.balance) return fieldFail("amount", `At most the balance, ${fmtMoney(l.balance, l.charge.currency)}.`);
      const [w] = await tx
        .insert(chargeWaivers)
        .values({ chargeId, branchId: l.charge.branchId, amount: fromCents(amount.cents), reason, requestedBy: access.user.id })
        .returning({ id: chargeWaivers.id });
      await audit(tx, access, l.charge, "waiver.requested", { waiverId: w!.id, amount: fromCents(amount.cents) });
      return { ok: true, waiverId: w!.id } as const;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") return fail("A waiver for this charge is already waiting for approval.");
    throw e;
  }
}

async function lockWaiver(tx: Tx, waiverId: string) {
  if (!isUuid(waiverId)) return null;
  const [w] = await tx.select().from(chargeWaivers).where(eq(chargeWaivers.id, waiverId)).for("update");
  return w ?? null;
}

/** Approve or reject a pending waiver. The approver can't be the person who asked. */
export async function decideWaiver(access: Access, waiverId: string, decision: "approve" | "reject", note: string): Promise<FinanceResult> {
  const why = note.trim().slice(0, 500);
  if (decision === "reject" && !why) return fieldFail("reason", "Say why the waiver is rejected.");
  if (decision !== "approve" && decision !== "reject") return fail("Unknown action.");
  return db.transaction(async (tx) => {
    const w = await lockWaiver(tx, waiverId);
    if (!w) return fail("This waiver does not exist or is outside your access.");
    const l = await lockCharge(tx, access, w.chargeId, "approve");
    if ("error" in l) return fail(l.error === NO_CHARGE ? "This waiver does not exist or is outside your access." : l.error!);
    if (w.status !== "PENDING") return fail("This waiver was already decided.");
    if (w.requestedBy === access.user.id) return fail("Someone else must approve or reject a waiver you asked for.");
    const amount = toCents(w.amount);
    if (decision === "approve") {
      if (l.charge.status === "CANCELLED") return fail("The charge was cancelled.");
      if (amount > l.balance) return fail(`The balance is now ${fmtMoney(l.balance, l.charge.currency)}, less than the waiver. Reject it and ask again.`);
      await tx.update(studentCharges).set({ waived: fromCents(l.figures.waived + amount) }).where(eq(studentCharges.id, l.charge.id));
    }
    await tx
      .update(chargeWaivers)
      .set({ status: decision === "approve" ? "APPROVED" : "REJECTED", decidedBy: access.user.id, decidedAt: sql`now()`, decisionNote: why || null })
      .where(eq(chargeWaivers.id, waiverId));
    await refreshCharges(tx, [l.charge.id]);
    await audit(tx, access, l.charge, decision === "approve" ? "waiver.approved" : "waiver.rejected", { waiverId, amount: w.amount, note: why || undefined });
    return { ok: true } as const;
  });
}

/** The person who asked (or anyone who manages charges) can withdraw a pending waiver. */
export async function cancelWaiver(access: Access, waiverId: string): Promise<FinanceResult> {
  return db.transaction(async (tx) => {
    const w = await lockWaiver(tx, waiverId);
    if (!w) return fail("This waiver does not exist or is outside your access.");
    const l = await lockCharge(tx, access, w.chargeId);
    if ("error" in l) return fail(l.error!);
    if (w.status !== "PENDING") return fail("This waiver was already decided.");
    await tx.update(chargeWaivers).set({ status: "CANCELLED", decidedBy: access.user.id, decidedAt: sql`now()` }).where(eq(chargeWaivers.id, waiverId));
    await audit(tx, access, l.charge, "waiver.cancelled", { waiverId });
    return { ok: true } as const;
  });
}
