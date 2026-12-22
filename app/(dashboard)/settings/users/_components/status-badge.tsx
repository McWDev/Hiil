import type { UserStatus } from "@/src/shared/db/schema";

const STYLES: Record<UserStatus, { label: string; className: string }> = {
  ACTIVE: { label: "Active", className: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  INVITED: { label: "Invited", className: "bg-sky-50 text-sky-800 ring-sky-200" },
  SUSPENDED: { label: "Suspended", className: "bg-amber-50 text-amber-800 ring-amber-200" },
  DISABLED: { label: "Deactivated", className: "bg-slate-100 text-slate-700 ring-slate-200" },
};

export function StatusBadge({ status }: { status: UserStatus }) {
  const s = STYLES[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${s.className}`}>
      {s.label}
    </span>
  );
}

export const STATUS_LABEL = Object.fromEntries(Object.entries(STYLES).map(([k, v]) => [k, v.label])) as Record<
  UserStatus,
  string
>;
