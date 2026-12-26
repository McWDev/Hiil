/**
 * Finance rules shared by the server (enforcement) and the UI. No database access.
 * FUNCTIONAL_REQUIREMENTS §7, WORKFLOWS §6.
 *
 * Money is handled as whole cents (integers) so sums never drift; the database keeps
 * numeric(14,2), read and written as "1234.50" strings.
 */
import type { ChargeStatus, PaymentStatus, WaiverStatus } from "@/src/shared/db/schema";
import { can, canEverywhere, canOperate, scopeFor, type Access, type BranchScope } from "@/src/modules/identity/rbac/policy";

/* ------------------------------------------------------------------ */
/* Money                                                              */
/* ------------------------------------------------------------------ */

export const MAX_CENTS = 99_999_999_999; // numeric(14,2) limit, less one digit of headroom

/** "1,234.5" → 123450 cents. null when empty; an error message when invalid. */
export function parseMoney(raw: string, opts: { allowZero?: boolean } = {}): number | { error: string } | null {
  const v = raw.trim().replace(/[\s,]/g, "");
  if (v === "") return null;
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(v)) return { error: "Enter an amount with up to two decimals." };
  const [whole, frac = ""] = v.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (cents > MAX_CENTS) return { error: "That amount is too large." };
  if (cents === 0 && !opts.allowZero) return { error: "The amount must be more than 0." };
  return cents;
}

/** "1234.50" (from the database) → 123450. */
export function toCents(numeric: string | number | null | undefined): number {
  if (numeric === null || numeric === undefined || numeric === "") return 0;
  const s = typeof numeric === "number" ? numeric.toFixed(2) : numeric;
  const neg = s.startsWith("-");
  const [whole, frac = ""] = (neg ? s.slice(1) : s).split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
  return neg ? -cents : cents;
}

/** 123450 → "1234.50" (for the database). */
export function fromCents(cents: number): string {
  const neg = cents < 0;
  const a = Math.abs(Math.round(cents));
  return `${neg ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}

/** 123450 → "USD 1,234.50". */
export function fmtMoney(cents: number, currency: string): string {
  const neg = cents < 0;
  const a = Math.abs(Math.round(cents));
  const whole = Math.floor(a / 100).toLocaleString("en-US");
  return `${neg ? "−" : ""}${currency} ${whole}.${String(a % 100).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Charges                                                            */
/* ------------------------------------------------------------------ */

export const CHARGE_STATUS_LABEL: Record<ChargeStatus, string> = {
  OPEN: "Unpaid",
  PARTIAL: "Part paid",
  PAID: "Paid",
  WAIVED: "Waived",
  CANCELLED: "Cancelled",
};
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  PENDING: "Pending",
  POSTED: "Posted",
  REVERSED: "Reversed",
  REFUNDED: "Refunded",
};
export const WAIVER_STATUS_LABEL: Record<WaiverStatus, string> = {
  PENDING: "Waiting for approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Withdrawn",
};

export const PAYMENT_METHODS = ["CASH", "MOBILE_MONEY", "BANK_TRANSFER", "CHEQUE", "CARD"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: "Cash",
  MOBILE_MONEY: "Mobile money",
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  CARD: "Card",
};
export const isPaymentMethod = (v: unknown): v is PaymentMethod => typeof v === "string" && (PAYMENT_METHODS as readonly string[]).includes(v);

/** What a charge still asks for: amount − discount − waived, and what is left after payments. */
export function chargeFigures(c: { amount: number; discount: number; waived: number; paid: number }) {
  const net = Math.max(0, c.amount - c.discount - c.waived);
  return { net, balance: Math.max(0, net - c.paid) };
}

/** Status from the figures; a cancelled charge stays cancelled. */
export function chargeStatus(c: { amount: number; discount: number; waived: number; paid: number; cancelled?: boolean }): ChargeStatus {
  if (c.cancelled) return "CANCELLED";
  const { balance } = chargeFigures(c);
  if (balance > 0) return c.paid > 0 ? "PARTIAL" : "OPEN";
  // Nothing left to pay: waived if reductions covered it all without any payment.
  return c.paid === 0 && c.discount + c.waived > 0 ? "WAIVED" : "PAID";
}

/**
 * Splits a payment over open charges, oldest due date first (charges without a due
 * date last). Returns the allocations and any amount left over.
 */
export function allocateOldestFirst(
  charges: readonly { id: string; balance: number; dueDate: string | null; createdAt: Date | string }[],
  amount: number,
): { allocations: { chargeId: string; amount: number }[]; left: number } {
  const order = [...charges]
    .filter((c) => c.balance > 0)
    .sort((a, b) => (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31") || new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const allocations: { chargeId: string; amount: number }[] = [];
  let left = amount;
  for (const c of order) {
    if (left <= 0) break;
    const take = Math.min(left, c.balance);
    allocations.push({ chargeId: c.id, amount: take });
    left -= take;
  }
  return { allocations, left };
}

/** "HA02-2026-000017". */
export const receiptNumber = (branchCode: string, year: number, seq: number) => `${branchCode}-${year}-${String(seq).padStart(6, "0")}`;

/* ------------------------------------------------------------------ */
/* Permissions                                                        */
/* ------------------------------------------------------------------ */

type Branch = { id: string; status: string };

/** Fee categories are institution-wide: Main Center. */
export const canManageFeeCategories = (access: Access) => canEverywhere(access, "finance.charges.manage");
/** Fee plans, charges, discounts and waiver requests in a branch. */
export const canManageCharges = (access: Access, b: Branch) => canOperate(access, "finance.charges.manage", b.id, b.status);
export const canRecordPayments = (access: Access, b: Branch) => canOperate(access, "finance.payments.record", b.id, b.status);
export const canReversePayments = (access: Access, b: Branch) => canOperate(access, "finance.payments.reverse", b.id, b.status);
export const canApproveWaivers = (access: Access, b: Branch) => canOperate(access, "finance.waivers.approve", b.id, b.status);

const FINANCE_PERMISSIONS = ["finance.view", "finance.charges.manage", "finance.payments.record", "finance.payments.reverse", "finance.waivers.approve"] as const;

export function financeScope(access: Access): BranchScope {
  const scopes = FINANCE_PERMISSIONS.map((p) => scopeFor(access, p));
  if (scopes.includes("all")) return "all";
  return [...new Set(scopes.flatMap((s) => (s === "all" ? [] : [...s])))];
}
export const canViewFinance = (access: Access, branchId: string) => FINANCE_PERMISSIONS.some((p) => can(access, p, branchId));
