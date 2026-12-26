"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import {
  addPlanItem,
  createFeeCategory,
  createFeePlan,
  deleteFeePlan,
  generateCharges,
  removePlanItem,
  updateFeeCategory,
  updatePlanItem,
  type FinanceResult,
} from "@/src/modules/finance/setup";
import { addCharge, cancelCharge, cancelWaiver, decideWaiver, requestWaiver, setDiscount } from "@/src/modules/finance/charges";
import { recordPayment, reversePayment } from "@/src/modules/finance/payments";
import type { ActionState } from "@/src/shared/ui/action-form";
import type { DecisionState } from "@/src/shared/ui/decision-form";

const str = (fd: FormData, key: string, max = 200) => String(fd.get(key) ?? "").slice(0, max);

function refresh() {
  revalidatePath("/finance", "layout");
  revalidatePath("/students", "layout");
  revalidatePath("/dashboard");
}
async function run(fn: () => Promise<FinanceResult>, message: string): Promise<ActionState> {
  const r = await fn();
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  refresh();
  return { ok: true, message };
}
async function decide(fn: () => Promise<FinanceResult>, action: string, message: string): Promise<DecisionState> {
  const r = await fn();
  if (!r.ok) return { error: r.error, fieldErrors: { reason: r.fieldErrors?.reason ?? r.fieldErrors?.amount }, action };
  refresh();
  return { ok: true, message, action };
}

/* Fee categories and plans */

export async function createFeeCategoryAction(_p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => createFeeCategory(a, { code: str(fd, "code", 40), name: str(fd, "name") }), "Fee category added.");
}
export async function updateFeeCategoryAction(id: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => updateFeeCategory(a, id, { name: str(fd, "name"), isActive: fd.get("isActive") === "on" }), "Fee category saved.");
}
export async function createFeePlanAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireAccess();
  const r = await createFeePlan(a, { branchId: str(fd, "branchId", 40), termId: str(fd, "termId", 40), name: str(fd, "name") });
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  refresh();
  redirect(`/finance/plans/${r.planId}`);
}
export async function deleteFeePlanAction(planId: string): Promise<ActionState> {
  const a = await requireAccess();
  const r = await deleteFeePlan(a, planId);
  if (!r.ok) return { error: r.error };
  refresh();
  redirect("/finance/plans?deleted=1");
}
export async function addPlanItemAction(planId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => addPlanItem(a, planId, { feeCategoryId: str(fd, "feeCategoryId", 40), amount: str(fd, "amount", 30), dueDate: str(fd, "dueDate", 10) }), "Fee added to the plan.");
}
export async function updatePlanItemAction(itemId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => updatePlanItem(a, itemId, { amount: str(fd, "amount", 30), dueDate: str(fd, "dueDate", 10) }), "Fee saved.");
}
export async function removePlanItemAction(itemId: string) {
  const a = await requireAccess();
  return run(() => removePlanItem(a, itemId), "Fee removed.");
}
export async function generateChargesAction(planId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireAccess();
  const r = await generateCharges(a, planId, fd.getAll("classId").map((v) => String(v).slice(0, 40)));
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  refresh();
  return {
    ok: true,
    message: r.created ? `${r.created} charge${r.created === 1 ? "" : "s"} created for ${r.students} student${r.students === 1 ? "" : "s"}.` : "Nothing new to charge: every student of these classes already has these fees.",
  };
}

/* Charges */

export async function addChargeAction(studentId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(
    () => addCharge(a, studentId, { feeCategoryId: str(fd, "feeCategoryId", 40), amount: str(fd, "amount", 30), dueDate: str(fd, "dueDate", 10), description: str(fd, "description") }),
    "Charge added.",
  );
}
export async function discountAction(chargeId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => setDiscount(a, chargeId, { amount: str(fd, "amount", 30), reason: str(fd, "reason", 400) }), "Discount saved.");
}
export async function cancelChargeAction(chargeId: string, _p: DecisionState, fd: FormData) {
  const a = await requireAccess();
  return decide(() => cancelCharge(a, chargeId, str(fd, "reason", 400)), "cancel", "Charge cancelled.");
}
export async function requestWaiverAction(chargeId: string, _p: ActionState, fd: FormData) {
  const a = await requireAccess();
  return run(() => requestWaiver(a, chargeId, { amount: str(fd, "amount", 30), reason: str(fd, "reason", 600) }), "Waiver requested. Someone else must approve it.");
}
export async function decideWaiverAction(waiverId: string, _p: DecisionState, fd: FormData) {
  const a = await requireAccess();
  const action = str(fd, "action", 20);
  return decide(() => decideWaiver(a, waiverId, action === "approve" ? "approve" : "reject", str(fd, "reason", 600)), action, action === "approve" ? "Waiver approved." : "Waiver rejected.");
}
export async function cancelWaiverAction(waiverId: string) {
  const a = await requireAccess();
  return run(() => cancelWaiver(a, waiverId), "Waiver withdrawn.");
}

/* Payments */

export async function recordPaymentAction(studentId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const a = await requireAccess();
  const allocations: Record<string, string> = {};
  for (const [key, value] of fd.entries()) {
    if (key.startsWith("alloc:") && typeof value === "string") allocations[key.slice(6, 50)] = value.slice(0, 30);
  }
  const r = await recordPayment(a, studentId, {
    amount: str(fd, "amount", 30),
    method: str(fd, "method", 30),
    reference: str(fd, "reference", 140),
    receivedOn: str(fd, "receivedOn", 10),
    note: str(fd, "note", 400),
    allocations,
    idempotencyKey: str(fd, "idempotencyKey", 40),
  });
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  refresh();
  redirect(`/finance/receipts/${r.paymentId}?new=1`);
}
export async function reversePaymentAction(paymentId: string, _p: DecisionState, fd: FormData) {
  const a = await requireAccess();
  const action = str(fd, "action", 20);
  const kind = action === "refund" ? "REFUNDED" : "REVERSED";
  return decide(() => reversePayment(a, paymentId, kind, str(fd, "reason", 400)), action, kind === "REFUNDED" ? "Payment marked as refunded." : "Payment reversed.");
}
