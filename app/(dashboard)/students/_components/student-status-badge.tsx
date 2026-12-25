import type { StudentStatus } from "@/src/shared/db/schema";
import { STUDENT_STATUS_LABEL } from "@/src/modules/students/rules";

const STYLES: Record<StudentStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  INACTIVE: "bg-amber-50 text-amber-800 ring-amber-200",
  GRADUATED: "bg-indigo-50 text-indigo-800 ring-indigo-200",
  WITHDRAWN: "bg-slate-100 text-slate-600 ring-slate-200",
  TRANSFERRED: "bg-sky-50 text-sky-800 ring-sky-200",
};

export function StudentStatusBadge({ status }: { status: StudentStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${STYLES[status]}`}>
      {STUDENT_STATUS_LABEL[status]}
    </span>
  );
}
