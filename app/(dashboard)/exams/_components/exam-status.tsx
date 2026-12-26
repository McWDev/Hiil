import type { ExamPaperStatus, ExamStatus } from "@/src/shared/db/schema";

const EXAM: Record<ExamStatus, string> = {
  SETUP: "bg-slate-100 text-slate-700 ring-slate-200",
  MARKING: "bg-sky-50 text-sky-800 ring-sky-200",
  PUBLISHED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
};
const PAPER: Record<ExamPaperStatus, string> = {
  DRAFT: "bg-slate-100 text-slate-700 ring-slate-200",
  SUBMITTED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
};

export function ExamStatusBadge({ status, label }: { status: ExamStatus; label: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${EXAM[status]}`}>{label}</span>;
}
export function PaperStatusBadge({ status, label }: { status: ExamPaperStatus; label: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${PAPER[status]}`}>{label}</span>;
}
