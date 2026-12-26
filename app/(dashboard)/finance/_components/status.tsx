import type { ChargeStatus, PaymentStatus, WaiverStatus } from "@/src/shared/db/schema";
import { institution } from "@/src/shared/config";
import { CHARGE_STATUS_LABEL, PAYMENT_STATUS_LABEL, WAIVER_STATUS_LABEL } from "@/src/modules/finance/rules";

const CHARGE: Record<ChargeStatus, string> = {
  OPEN: "bg-amber-50 text-amber-800 ring-amber-200",
  PARTIAL: "bg-sky-50 text-sky-800 ring-sky-200",
  PAID: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  WAIVED: "bg-violet-50 text-violet-800 ring-violet-200",
  CANCELLED: "bg-slate-100 text-slate-600 ring-slate-200",
};
const PAYMENT: Record<PaymentStatus, string> = {
  PENDING: "bg-slate-100 text-slate-700 ring-slate-200",
  POSTED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  REVERSED: "bg-slate-100 text-slate-600 ring-slate-200",
  REFUNDED: "bg-amber-50 text-amber-800 ring-amber-200",
};
const WAIVER: Record<WaiverStatus, string> = {
  PENDING: "bg-sky-50 text-sky-800 ring-sky-200",
  APPROVED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  REJECTED: "bg-slate-100 text-slate-700 ring-slate-200",
  CANCELLED: "bg-slate-100 text-slate-600 ring-slate-200",
};
const pill = "rounded-full px-2 py-0.5 text-xs font-medium ring-1";

export const ChargeBadge = ({ status }: { status: ChargeStatus }) => <span className={`${pill} ${CHARGE[status]}`}>{CHARGE_STATUS_LABEL[status]}</span>;
export const PaymentBadge = ({ status }: { status: PaymentStatus }) => <span className={`${pill} ${PAYMENT[status]}`}>{PAYMENT_STATUS_LABEL[status]}</span>;
export const WaiverBadge = ({ status }: { status: WaiverStatus }) => <span className={`${pill} ${WAIVER[status]}`}>{WAIVER_STATUS_LABEL[status]}</span>;

export const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: institution.timeZone });
