import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Info } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { getPaperSheet } from "@/src/modules/exams/marks";
import { PAPER_STATUS_LABEL, fmtMarks } from "@/src/modules/exams/rules";
import { DecisionForm } from "@/src/shared/ui/decision-form";
import { fmtDay } from "@/app/(dashboard)/academics/_components/fields";
import { returnPaperAction, saveMarksAction } from "../../../actions";
import { PaperStatusBadge } from "../../../_components/exam-status";
import { MarkSheet } from "../../../_components/mark-sheet";

export const metadata: Metadata = { title: "Marks · HAMS" };

const fmtTime = (d: Date) => d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";

export default function PaperPage({ params }: PageProps<"/exams/[id]/papers/[paperId]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <PaperView params={params} />
    </Suspense>
  );
}

async function PaperView({ params }: { params: PageProps<"/exams/[id]/papers/[paperId]">["params"] }) {
  const access = await requireAccess();
  const { id, paperId } = await params;
  const p = await getPaperSheet(access, paperId);
  if (!p || p.examId !== id) notFound();
  const hidden = p.rows.length === 0 && p.examStatus !== "PUBLISHED";

  return (
    <div className="space-y-6">
      <Link href={`/exams/${p.examId}`} className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
        <ArrowLeft aria-hidden className="h-4 w-4" /> {p.examName}
      </Link>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-slate-900">
              <span className="font-mono text-base text-slate-500">{p.course.code}</span> {p.course.name}
              <PaperStatusBadge status={p.status} label={PAPER_STATUS_LABEL[p.status]} />
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {p.className} · {p.examName} · {p.term.name}, {p.year.name} · {p.branch.name}
              {p.sitsOn && ` · sits ${fmtDay(p.sitsOn)}`}
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-semibold tabular-nums text-slate-900">{fmtMarks(p.maxMarks)}</p>
            <p className="text-xs text-slate-500">maximum marks</p>
          </div>
        </div>
        {p.status === "SUBMITTED" && p.submittedAt && (
          <p className="mt-3 text-sm text-slate-600">
            Submitted {p.submittedByName ? `by ${p.submittedByName} ` : ""}on {fmtTime(p.submittedAt)}.
          </p>
        )}
        {p.problem && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" /> {p.problem}
          </p>
        )}
        {p.canReturn && (
          <div className="mt-4 max-w-xl">
            <DecisionForm
              submit={returnPaperAction.bind(null, p.id)}
              group="paper-return"
              actions={[{ action: "return", label: "Return to draft", explain: "The marks can then be changed and submitted again. The reason is recorded.", reasonRequired: true }]}
            />
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        {hidden ? (
          <p className="py-10 text-center text-sm text-slate-600">Marks are shown here once the results are published.</p>
        ) : p.rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-600">No students were in {p.className} during {p.term.name}.</p>
        ) : (
          <MarkSheet
            key={p.status}
            action={saveMarksAction.bind(null, p.id)}
            rows={p.rows}
            maxMarks={p.maxMarks}
            editable={p.canEnter}
          />
        )}
      </section>
    </div>
  );
}
