import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { branches, paymentAllocations, payments, receiptCounters, studentCharges, students } from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { institution } from "@/src/shared/config";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { isIsoDay, isoDayIn } from "@/src/modules/attendance/rules";
import { allocateOldestFirst, canRecordPayments, canReversePayments, canViewFinance, chargeFigures, fmtMoney, fromCents, isPaymentMethod, receiptNumber, toCents } from "./rules";
import { paidByCharge, refreshCharges } from "./charges";
import { fail, fieldFail, isUuid, money, type FinanceResult } from "./setup";

/**
 * Payments (WORKFLOWS §6): the server works out what is outstanding, splits the
 * payment over the chosen charges (or oldest first), numbers the receipt from a
 * per-branch, per-year counter and audits, all in one transaction. A form key makes
 * a double submit record the payment once. Payments are never deleted or edited:
 * a reversal or refund marks them and keeps the record.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type PaymentInput = {
  amount: string;
  method: string;
  reference: string;
  receivedOn: string;
  note: string;
  /** chargeId → amount typed by the cashier; empty = oldest first. */
  allocations: Record<string, string>;
  idempotencyKey: string;
};

async function nextReceipt(tx: Tx, branch: { id: string; code: string }, year: number) {
  const [row] = await tx
    .insert(receiptCounters)
    .values({ branchId: branch.id, year, last: 1 })
    .onConflictDoUpdate({ target: [receiptCounters.branchId, receiptCounters.year], set: { last: sql`${receiptCounters.last} + 1` } })
    .returning({ last: receiptCounters.last });
  return receiptNumber(branch.code, year, row!.last);
}

export async function recordPayment(access: Access, studentId: string, input: PaymentInput): Promise<FinanceResult<{ paymentId: string; receiptNumber: string; duplicate: boolean }>> {
  if (!isUuid(studentId)) return fail("Student not found.");
  if (!isUuid(input.idempotencyKey)) return fail("The form expired. Reload the page and try again.");
  const amount = money(input.amount, "amount");
  if ("error" in amount) return amount.error!;
  if (!isPaymentMethod(input.method)) return fieldFail("method", "Choose how the money was paid.");
  const reference = input.reference.trim().slice(0, 120) || null;
  if (input.method !== "CASH" && !reference) return fieldFail("reference", "Enter the transaction or cheque reference.");
  const today = isoDayIn(institution.timeZone);
  const day = input.receivedOn.trim() || today;
  if (!isIsoDay(day)) return fieldFail("receivedOn", "Use a valid date.");
  if (day > today) return fieldFail("receivedOn", "The payment date can't be in the future.");

  // Typed allocations, validated before touching the database.
  const typed = new Map<string, number>();
  for (const [chargeId, raw] of Object.entries(input.allocations)) {
    if (!isUuid(chargeId) || !raw.trim()) continue;
    const m = money(raw, `alloc:${chargeId}`, { allowZero: true });
    if ("error" in m) return m.error!;
    if (m.cents > 0) typed.set(chargeId, m.cents);
  }

  const existing = async () => {
    const [p] = await db.select({ id: payments.id, receiptNumber: payments.receiptNumber, studentId: payments.studentId }).from(payments).where(eq(payments.idempotencyKey, input.idempotencyKey));
    return p && p.studentId === studentId ? ({ ok: true, paymentId: p.id, receiptNumber: p.receiptNumber, duplicate: true } as const) : null;
  };
  const again = await existing();
  if (again) return again;

  try {
    return await db.transaction(async (tx) => {
      const [s] = await tx
        .select({ id: students.id, branchId: students.branchId, branch: { id: branches.id, code: branches.code, status: branches.status } })
        .from(students)
        .innerJoin(branches, eq(branches.id, students.branchId))
        .where(eq(students.id, studentId))
        .for("share", { of: students });
      if (!s || !canViewFinance(access, s.branchId)) return fail("Student not found.");
      if (!canRecordPayments(access, s.branch)) return fail(s.branch.status !== "ACTIVE" ? "The branch is not active." : "You cannot record payments in this branch.");

      // Lock the student's open charges in this branch (stable order avoids deadlocks).
      const open = await tx
        .select()
        .from(studentCharges)
        .where(and(eq(studentCharges.studentId, s.id), eq(studentCharges.branchId, s.branchId), inArray(studentCharges.status, ["OPEN", "PARTIAL"])))
        .orderBy(asc(studentCharges.id))
        .for("update");
      const paid = await paidByCharge(tx, open.map((c) => c.id));
      const balances = open.map((c) => ({
        id: c.id,
        dueDate: c.dueDate,
        createdAt: c.createdAt,
        currency: c.currency,
        balance: chargeFigures({ amount: toCents(c.amount), discount: toCents(c.discount), waived: toCents(c.waived), paid: paid.get(c.id) ?? 0 }).balance,
      }));
      const outstanding = balances.reduce((t, c) => t + c.balance, 0);
      if (outstanding === 0) return fail("This student has nothing to pay in this branch.");
      if (amount.cents > outstanding) return fieldFail("amount", `More than the outstanding balance (${fmtMoney(outstanding, institution.currency)}).`);

      let allocations: { chargeId: string; amount: number }[];
      if (typed.size) {
        for (const [chargeId, cents] of typed) {
          const c = balances.find((b) => b.id === chargeId);
          if (!c) return fail("A chosen charge is no longer open. Reload the page and try again.");
          if (cents > c.balance) return fieldFail(`alloc:${chargeId}`, `At most ${fmtMoney(c.balance, c.currency)}.`);
        }
        const sum = [...typed.values()].reduce((t, v) => t + v, 0);
        if (sum !== amount.cents) return fieldFail("amount", `The amounts per charge add up to ${fmtMoney(sum, institution.currency)}, not ${fmtMoney(amount.cents, institution.currency)}.`);
        allocations = [...typed].map(([chargeId, cents]) => ({ chargeId, amount: cents }));
      } else {
        allocations = allocateOldestFirst(balances, amount.cents).allocations;
      }

      const receipt = await nextReceipt(tx, s.branch, Number(day.slice(0, 4)));
      // Today's payments keep the time; back-dated ones are stamped at noon of that day.
      const receivedAt = day === today ? sql`now()` : sql`${`${day}T12:00:00Z`}::timestamptz`;
      const [p] = await tx
        .insert(payments)
        .values({
          receiptNumber: receipt,
          studentId: s.id,
          branchId: s.branchId,
          amount: fromCents(amount.cents),
          currency: institution.currency,
          method: input.method,
          reference,
          receivedAt,
          receivedBy: access.user.id,
          idempotencyKey: input.idempotencyKey,
          note: input.note.trim().slice(0, 300) || null,
        })
        .returning({ id: payments.id });
      await tx.insert(paymentAllocations).values(allocations.map((a) => ({ paymentId: p!.id, chargeId: a.chargeId, amount: fromCents(a.amount) })));
      await refreshCharges(tx, allocations.map((a) => a.chargeId));
      await recordAudit(
        {
          action: "payment.recorded",
          entityType: "payment",
          entityId: p!.id,
          branchId: s.branchId,
          actorUserId: access.user.id,
          metadata: { studentId: s.id, receipt, amount: fromCents(amount.cents), method: input.method, charges: allocations.length },
        },
        tx,
      );
      return { ok: true, paymentId: p!.id, receiptNumber: receipt, duplicate: false } as const;
    });
  } catch (e) {
    // Two submits with the same key at once: the second one loses the race.
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") {
      const dup = await existing();
      if (dup) return dup;
    }
    throw e;
  }
}

/** Marks a posted payment reversed (a mistake) or refunded (money given back), with a reason. */
export async function reversePayment(access: Access, paymentId: string, kind: "REVERSED" | "REFUNDED", reason: string): Promise<FinanceResult> {
  const why = reason.trim().slice(0, 300);
  if (!why) return fieldFail("reason", kind === "REFUNDED" ? "Say why the money is refunded." : "Say why the payment is reversed.");
  if (kind !== "REVERSED" && kind !== "REFUNDED") return fail("Unknown action.");
  if (!isUuid(paymentId)) return fail("Payment not found.");
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ payment: payments, branch: { id: branches.id, status: branches.status } })
      .from(payments)
      .innerJoin(branches, eq(branches.id, payments.branchId))
      .where(eq(payments.id, paymentId))
      .for("update", { of: payments });
    if (!row || !canViewFinance(access, row.branch.id)) return fail("Payment not found.");
    if (!canReversePayments(access, row.branch)) return fail(row.branch.status !== "ACTIVE" ? "The branch is not active." : "Only people allowed to reverse payments can do this.");
    if (row.payment.status !== "POSTED") return fail("This payment was already reversed or refunded.");
    const chargeIds = (await tx.select({ id: paymentAllocations.chargeId }).from(paymentAllocations).where(eq(paymentAllocations.paymentId, paymentId))).map((a) => a.id);
    if (chargeIds.length) await tx.select({ id: studentCharges.id }).from(studentCharges).where(inArray(studentCharges.id, chargeIds)).orderBy(asc(studentCharges.id)).for("update");
    await tx.update(payments).set({ status: kind, reversedBy: access.user.id, reversedAt: sql`now()`, reversalReason: why }).where(eq(payments.id, paymentId));
    await refreshCharges(tx, chargeIds);
    await recordAudit(
      {
        action: kind === "REFUNDED" ? "payment.refunded" : "payment.reversed",
        entityType: "payment",
        entityId: paymentId,
        branchId: row.branch.id,
        actorUserId: access.user.id,
        metadata: { studentId: row.payment.studentId, receipt: row.payment.receiptNumber, amount: row.payment.amount, reason: why },
      },
      tx,
    );
    return { ok: true } as const;
  });
}
