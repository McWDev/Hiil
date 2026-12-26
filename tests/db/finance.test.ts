import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq, inArray, or } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  auditLogs,
  branches,
  chargeWaivers,
  classSections,
  feeCategories,
  feePlans,
  paymentAllocations,
  payments,
  receiptCounters,
  studentCharges,
  studentEnrollments,
  students,
  terms,
} from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { createAcademicYear, createClassSection, createTerm } from "@/src/modules/academics/commands";
import { enrollStudents } from "@/src/modules/academics/enrollments";
import { addPlanItem, createFeeCategory, createFeePlan, deleteFeePlan, generateCharges, removePlanItem, updateFeeCategory } from "@/src/modules/finance/setup";
import { addCharge, cancelCharge, decideWaiver, requestWaiver, setDiscount } from "@/src/modules/finance/charges";
import { recordPayment, reversePayment, type PaymentInput } from "@/src/modules/finance/payments";
import { getFeePlan, getReceipt, listOutstanding, listWaivers, studentStatement } from "@/src/modules/finance/queries";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const as: Record<"mca" | "fmA" | "cashA" | "baA" | "fmB", Access> = {} as never;
const ids = { years: [] as string[], branches: [] as string[], students: [] as string[], categories: [] as string[] };
const br = { A: "", B: "", codeA: "" };
// Distant past calendars that never meet other tests' or real years.
const base = 3000 + Math.floor(Math.random() * 300);
const d = (offset: number, md: string) => `${base + offset}-${md}`;

type U = { id: string; username: string; fullName: string; isMainCenter: boolean };
const accessOf = (u: U) => loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });

let next = 0;
/** A year and term, one class in branch A with `n` active students, and two fee categories. */
async function setup(n: number) {
  const off = (next += 2);
  const y = await createAcademicYear(as.mca, { name: `ZZT ${uid()}`, startsOn: d(off, "09-01"), endsOn: d(off + 1, "06-30") });
  if (!y.ok) throw new Error(JSON.stringify(y));
  ids.years.push(y.yearId);
  const t = await createTerm(as.mca, y.yearId, { name: "Term 1", startsOn: d(off, "09-01"), endsOn: d(off, "12-20") });
  if (!t.ok) throw new Error(JSON.stringify(t));
  const c = await createClassSection(as.mca, { branchId: br.A, academicYearId: y.yearId, name: `Class ${uid()}`, capacity: "" });
  if (!c.ok) throw new Error(JSON.stringify(c));
  const kids: string[] = [];
  for (let i = 0; i < n; i++) {
    const [s] = await db.insert(students).values({ studentNumber: `ZZT-${uid()}`, branchId: br.A, fullName: `Zz Fee${i} ${uid()}`, status: "ACTIVE" }).returning();
    ids.students.push(s!.id);
    kids.push(s!.id);
  }
  const e = await enrollStudents(as.mca, { classId: c.classId, termId: t.termId, studentIds: kids, startsOn: d(off, "09-01") });
  if (!e.ok) throw new Error(JSON.stringify(e));
  const category = async (name: string) => {
    const r = await createFeeCategory(as.mca, { code: `ZZT-${uid().toUpperCase()}`, name });
    if (!r.ok) throw new Error(JSON.stringify(r));
    ids.categories.push(r.categoryId);
    return r.categoryId;
  };
  return { termId: t.termId, classId: c.classId, tuition: await category("Tuition"), exam: await category("Exam fee"), students: kids, day: (md: string) => d(off, md) };
}

/** A plan of tuition 100.00 (due early) + exam fee 30.00 (due later), charged to the class. */
async function chargedPlan(x: Awaited<ReturnType<typeof setup>>) {
  const p = await createFeePlan(as.fmA, { branchId: br.A, termId: x.termId, name: `Fees ${uid()}` });
  if (!p.ok) throw new Error(JSON.stringify(p));
  expect((await addPlanItem(as.fmA, p.planId, { feeCategoryId: x.tuition, amount: "100", dueDate: x.day("09-15") })).ok).toBe(true);
  expect((await addPlanItem(as.fmA, p.planId, { feeCategoryId: x.exam, amount: "30", dueDate: x.day("11-30") })).ok).toBe(true);
  const g = await generateCharges(as.fmA, p.planId, [x.classId]);
  expect(g).toMatchObject({ ok: true, created: x.students.length * 2, students: x.students.length });
  return p.planId;
}

const pay = (over: Partial<PaymentInput> = {}): PaymentInput => ({
  amount: "10",
  method: "CASH",
  reference: "",
  receivedOn: "",
  note: "",
  allocations: {},
  idempotencyKey: randomUUID(),
  ...over,
});
const chargesOf = async (studentId: string) => (await studentStatement(as.fmA, studentId))!.charges;

beforeAll(async () => {
  br.codeA = `ZZT-FA${uid()}`;
  const rows = await db
    .insert(branches)
    .values([
      { code: br.codeA, name: "Fin A", status: "ACTIVE" },
      { code: `ZZT-FB${uid()}`, name: "Fin B", status: "ACTIVE" },
    ])
    .returning();
  Object.assign(br, { A: rows[0]!.id, B: rows[1]!.id });
  ids.branches.push(br.A, br.B);
  const mca = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(mca.id, "MAIN_CENTER_ADMIN");
  const users: Record<string, U> = { mca };
  for (const [key, role, branch] of [
    ["fmA", "FINANCE_MANAGER", br.A],
    ["cashA", "CASHIER", br.A],
    ["baA", "BRANCH_ADMIN", br.A],
    ["fmB", "FINANCE_MANAGER", br.B],
  ] as const) {
    const u = await fx.createUser();
    await fx.grantRole(u.id, role);
    await fx.assignBranch(u.id, branch);
    users[key] = u;
  }
  for (const [k, u] of Object.entries(users)) as[k as keyof typeof as] = await accessOf(u);
});

afterAll(async () => {
  const payIds = (await db.select({ id: payments.id }).from(payments).where(inArray(payments.branchId, ids.branches))).map((p) => p.id);
  if (payIds.length) await db.delete(paymentAllocations).where(inArray(paymentAllocations.paymentId, payIds));
  await db.delete(payments).where(inArray(payments.branchId, ids.branches));
  await db.delete(chargeWaivers).where(inArray(chargeWaivers.branchId, ids.branches));
  await db.delete(studentCharges).where(inArray(studentCharges.branchId, ids.branches));
  await db.delete(feePlans).where(inArray(feePlans.branchId, ids.branches)); // items go with them
  await db.delete(receiptCounters).where(inArray(receiptCounters.branchId, ids.branches));
  if (ids.categories.length) {
    await db.delete(auditLogs).where(inArray(auditLogs.entityId, ids.categories));
    await db.delete(feeCategories).where(inArray(feeCategories.id, ids.categories));
  }
  if (ids.students.length) {
    await db.delete(studentEnrollments).where(inArray(studentEnrollments.studentId, ids.students));
    await db.delete(auditLogs).where(or(inArray(auditLogs.entityId, ids.students), inArray(auditLogs.branchId, ids.branches)));
    await db.delete(students).where(inArray(students.id, ids.students));
  }
  const termIds = ids.years.length ? (await db.select({ id: terms.id }).from(terms).where(inArray(terms.academicYearId, ids.years))).map((t) => t.id) : [];
  const classIds = (await db.select({ id: classSections.id }).from(classSections).where(inArray(classSections.branchId, ids.branches))).map((c) => c.id);
  const all = [...ids.years, ...termIds, ...classIds];
  if (all.length) await db.delete(auditLogs).where(inArray(auditLogs.entityId, all));
  await db.delete(classSections).where(inArray(classSections.branchId, ids.branches));
  if (ids.years.length) {
    await db.delete(terms).where(inArray(terms.academicYearId, ids.years));
    await db.delete(academicYears).where(inArray(academicYears.id, ids.years));
  }
  await fx.cleanup();
  await db.delete(branches).where(inArray(branches.id, ids.branches));
});

describe("fee setup", () => {
  it("only Main Center manages fee categories", async () => {
    const code = `ZZT-${uid().toUpperCase()}`;
    expect((await createFeeCategory(as.fmA, { code, name: "Uniform" })).ok).toBe(false);
    expect(await createFeeCategory(as.mca, { code: "bad code!", name: "Uniform" })).toMatchObject({ ok: false, fieldErrors: { code: expect.any(Array) } });
    const c = await createFeeCategory(as.mca, { code, name: "Uniform" });
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    ids.categories.push(c.categoryId);
    expect((await createFeeCategory(as.mca, { code, name: "Again" })).ok).toBe(false); // duplicate code
    expect((await updateFeeCategory(as.fmA, c.categoryId, { name: "Uniforms", isActive: true })).ok).toBe(false);
    expect((await updateFeeCategory(as.mca, c.categoryId, { name: "Uniforms", isActive: false })).ok).toBe(true);
  });

  it("a plan charges each class student once; running it again skips them", async () => {
    const x = await setup(2);
    expect((await createFeePlan(as.fmB, { branchId: br.A, termId: x.termId, name: "Nope" })).ok).toBe(false); // other branch
    expect((await createFeePlan(as.cashA, { branchId: br.A, termId: x.termId, name: "Nope" })).ok).toBe(false); // cashier
    const planId = await chargedPlan(x);
    expect(await generateCharges(as.fmA, planId, [x.classId])).toMatchObject({ ok: true, created: 0 });

    const plan = await getFeePlan(as.fmA, planId);
    expect(plan).toMatchObject({ totalCents: 13000, canManage: true });
    expect(plan!.classes.find((c) => c.id === x.classId)!.charged).toBe(2);
    expect(await getFeePlan(as.fmB, planId)).toBeNull();

    // Charged fees can no longer be removed, and the plan can't be deleted.
    expect((await removePlanItem(as.fmA, plan!.items[0]!.id)).ok).toBe(false);
    expect((await deleteFeePlan(as.fmA, planId)).ok).toBe(false);

    const st = await studentStatement(as.fmA, x.students[0]!);
    expect(st!.totals).toMatchObject({ charged: 13000, paid: 0, balance: 13000 });
    expect(st!.charges.map((c) => c.status)).toEqual(["OPEN", "OPEN"]);
    expect(await studentStatement(as.fmB, x.students[0]!)).toBeNull();
    expect((await listOutstanding(as.fmA)).some((r) => r.studentId === x.students[0])).toBe(true);
  });
});

describe("discounts and waivers", () => {
  it("discounts can't go below what is paid; a waiver needs a second person", async () => {
    const x = await setup(1);
    await chargedPlan(x);
    const s = x.students[0]!;
    const tuition = (await chargesOf(s)).find((c) => c.amount === 10000)!;

    expect((await setDiscount(as.cashA, tuition.id, { amount: "10", reason: "Sibling" })).ok).toBe(false);
    expect((await setDiscount(as.fmA, tuition.id, { amount: "101", reason: "Too much" })).ok).toBe(false);
    expect((await setDiscount(as.fmA, tuition.id, { amount: "10", reason: "Sibling discount" })).ok).toBe(true);
    expect((await recordPayment(as.cashA, s, pay({ amount: "80", allocations: { [tuition.id]: "80" } }))).ok).toBe(true);
    // 100 − 10 discount − 80 paid = 10 left. A 25 discount would leave less than was paid.
    expect((await setDiscount(as.fmA, tuition.id, { amount: "25", reason: "More" })).ok).toBe(false);

    expect((await requestWaiver(as.mca, tuition.id, { amount: "11", reason: "Hardship" })).ok).toBe(false); // above balance
    const w = await requestWaiver(as.mca, tuition.id, { amount: "10", reason: "Hardship case" });
    expect(w.ok).toBe(true);
    if (!w.ok) return;
    expect((await requestWaiver(as.mca, tuition.id, { amount: "5", reason: "Again" })).ok).toBe(false); // one pending at a time
    expect(await decideWaiver(as.mca, w.waiverId, "approve", "")).toMatchObject({ ok: false, error: expect.stringContaining("Someone else") });
    expect((await decideWaiver(as.fmA, w.waiverId, "approve", "")).ok).toBe(false); // no approval permission
    expect((await listWaivers(as.baA, { status: "PENDING" })).find((r) => r.w.id === w.waiverId)?.canDecide).toBe(true);
    expect((await decideWaiver(as.baA, w.waiverId, "approve", "OK")).ok).toBe(true);
    expect((await decideWaiver(as.baA, w.waiverId, "reject", "Late")).ok).toBe(false); // already decided

    const after = (await chargesOf(s)).find((c) => c.id === tuition.id)!;
    expect(after).toMatchObject({ status: "PAID", balance: 0 });
    const actions = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, tuition.id))).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["charge.discounted", "waiver.requested", "waiver.approved"]));
  });
});

describe("payments", () => {
  it("pays oldest first, refuses too much, and numbers receipts per branch", async () => {
    const x = await setup(1);
    await chargedPlan(x);
    const s = x.students[0]!;

    expect(await recordPayment(as.cashA, s, pay({ amount: "131" }))).toMatchObject({ ok: false, fieldErrors: { amount: expect.any(Array) } });
    expect(await recordPayment(as.cashA, s, pay({ method: "MOBILE_MONEY" }))).toMatchObject({ ok: false, fieldErrors: { reference: expect.any(Array) } });
    expect(await recordPayment(as.cashA, s, pay({ receivedOn: "2999-01-01" }))).toMatchObject({ ok: false, fieldErrors: { receivedOn: expect.any(Array) } });
    expect((await recordPayment(as.fmB, s, pay())).ok).toBe(false); // other branch

    const key = randomUUID();
    const first = await recordPayment(as.cashA, s, pay({ amount: "120", idempotencyKey: key }));
    expect(first).toMatchObject({ ok: true, duplicate: false });
    if (!first.ok) return;
    const year = Number(first.receiptNumber.split("-").at(-2));
    expect(first.receiptNumber).toMatch(new RegExp(`^${br.codeA}-${year}-\\d{6}$`));
    // A double submit gives back the same payment.
    expect(await recordPayment(as.cashA, s, pay({ amount: "120", idempotencyKey: key }))).toMatchObject({ ok: true, duplicate: true, paymentId: first.paymentId });

    const charges = await chargesOf(s);
    expect(charges.find((c) => c.amount === 10000)).toMatchObject({ status: "PAID", balance: 0 });
    expect(charges.find((c) => c.amount === 3000)).toMatchObject({ status: "PARTIAL", balance: 1000 });

    // A split must add up to the amount.
    const examFee = charges.find((c) => c.amount === 3000)!;
    expect(await recordPayment(as.cashA, s, pay({ amount: "10", allocations: { [examFee.id]: "5" } }))).toMatchObject({ ok: false, fieldErrors: { amount: expect.any(Array) } });
    const second = await recordPayment(as.cashA, s, pay({ amount: "10", method: "BANK_TRANSFER", reference: "TX-1", allocations: { [examFee.id]: "10" } }));
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const seq = (r: string) => Number(r.split("-").at(-1));
    expect(seq(second.receiptNumber)).toBe(seq(first.receiptNumber) + 1);
    expect(await recordPayment(as.cashA, s, pay())).toMatchObject({ ok: false, error: expect.stringContaining("nothing to pay") });

    const receipt = await getReceipt(as.cashA, first.paymentId);
    expect(receipt).not.toBeNull();
    expect(await getReceipt(as.fmB, first.paymentId)).toBeNull();
    expect((await studentStatement(as.fmA, s))!.totals).toMatchObject({ charged: 13000, paid: 13000, balance: 0 });
  });

  it("reversing or refunding reopens the charges; paid charges can't be cancelled", async () => {
    const x = await setup(1);
    await chargedPlan(x);
    const s = x.students[0]!;
    const p = await recordPayment(as.cashA, s, pay({ amount: "130" }));
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    const tuition = (await chargesOf(s)).find((c) => c.amount === 10000)!;
    expect((await cancelCharge(as.fmA, tuition.id, "Mistake")).ok).toBe(false);

    expect((await reversePayment(as.cashA, p.paymentId, "REVERSED", "Typo")).ok).toBe(false); // cashier can't
    expect(await reversePayment(as.fmA, p.paymentId, "REFUNDED", "")).toMatchObject({ ok: false, fieldErrors: { reason: expect.any(Array) } });
    expect((await reversePayment(as.fmA, p.paymentId, "REFUNDED", "Left the school"))).toMatchObject({ ok: true });
    expect((await reversePayment(as.fmA, p.paymentId, "REVERSED", "Again"))).toMatchObject({ ok: false });

    const st = await studentStatement(as.fmA, s);
    expect(st!.totals).toMatchObject({ paid: 0, balance: 13000 });
    expect(st!.charges.every((c) => c.status === "OPEN")).toBe(true);
    expect(st!.payments.find((pp) => pp.id === p.paymentId)?.status).toBe("REFUNDED");

    // With nothing paid, a mistaken charge can be cancelled (with a reason), and it no longer counts.
    expect(await cancelCharge(as.fmA, tuition.id, "")).toMatchObject({ ok: false, fieldErrors: { reason: expect.any(Array) } });
    expect((await cancelCharge(as.fmA, tuition.id, "Charged by mistake")).ok).toBe(true);
    expect((await studentStatement(as.fmA, s))!.totals.balance).toBe(3000);

    // A one-off charge.
    const one = await addCharge(as.fmA, s, { feeCategoryId: x.exam, amount: "5", dueDate: "", description: "Lost library book" });
    expect(one.ok).toBe(true);
    expect((await addCharge(as.cashA, s, { feeCategoryId: x.exam, amount: "5", dueDate: "", description: "No" })).ok).toBe(false);
    expect((await studentStatement(as.fmA, s))!.totals.balance).toBe(3500);
  });
});
