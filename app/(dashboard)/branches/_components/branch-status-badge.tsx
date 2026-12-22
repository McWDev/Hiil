import type { BranchStatus } from "@/src/shared/db/schema";
import { BRANCH_STATUS_LABEL } from "@/src/modules/branches/lifecycle";

const STYLES: Record<BranchStatus, string> = {
  PENDING_APPROVAL: "bg-amber-50 text-amber-800 ring-amber-200",
  APPROVED: "bg-sky-50 text-sky-800 ring-sky-200",
  ACTIVE: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  SUSPENDED: "bg-orange-50 text-orange-800 ring-orange-200",
  REJECTED: "bg-slate-100 text-slate-700 ring-slate-200",
  ARCHIVED: "bg-slate-100 text-slate-500 ring-slate-200",
};

export function BranchStatusBadge({ status }: { status: BranchStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${STYLES[status]}`}>
      {BRANCH_STATUS_LABEL[status]}
    </span>
  );
}
