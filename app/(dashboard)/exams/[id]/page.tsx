import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, FileText, Info, PenLine } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { getExam, type PaperRow } from "@/src/modules/exams/queries";
import { EXAM_STATUS_LABEL, PAPER_STATUS_LABEL, fmtMarks } from "@/src/modules/exams/rules";
import { ActionForm } from "@/src/shared/ui/action-form";
import { DecisionForm } from "@/src/shared/ui/decision-form";
import { secondaryButton } from "@/src/shared/ui/form";
import { Field, fmtDay, fmtRange } from "@/app/(dashboard)/academics/_components/fields";
import { addPapersAction, deleteExamAction, examWorkflowAction, removePaperAction, updateExamAction, updatePaperAction } from "../actions";
import { ExamStatusBadge, PaperStatusBadge } from "../_components/exam-status";

export const metadata: Metadata = { title: "Exam · HAMS" };

const smallButton = `${secondaryButton} px-3 py-2`;
const EXAM_LABELS = { name: "Exam name", weight: "Weight", startsOn: "Starts", endsOn: "Ends" };
const PAPER_LABELS = { classId: "Class", courseId: "Courses", maxMarks: "Maximum marks", sitsOn: "Sitting date" };

export default function ExamPage({ params }: PageProps<"/exams/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/exams" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800">
        <ArrowLeft aria-hidden className="h-4 w-4" /> All exams
      </Link>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <ExamView params={params} />
      </Suspense>
    </div>
  );
}

async function ExamView({ params }: { params: PageProps<"/exams/[id]">["params"] }) {
  const access = await requireAccess();
  const { id } = await params;
  const e = await getExam(access, id);
  if (!e) notFound();

  const byClass = new Map<string, { id: string; name: string; papers: PaperRow[] }>();
  for (const p of e.papers) {
    const c = byClass.get(p.classId) ?? { id: p.classId, name: p.className, papers: [] };
    c.papers.push(p);
    byClass.set(p.classId, c);
  }
  const submitted = e.papers.filter((p) => p.status === "SUBMITTED").length;
  const editable = e.canManage && e.status !== "PUBLISHED";
  const showResults = e.status === "PUBLISHED" || e.seesUnpublished;

  const actions = [
    ...(e.canManage && e.status === "SETUP"
      ? [{ action: "open", label: "Open marking", explain: "Teachers can then enter marks on every paper. You can still add papers.", reasonRequired: false }]
      : []),
    ...(e.canPublish && e.status === "MARKING"
      ? [{
          action: "publish",
          label: "Publish results",
          explain:
            submitted === e.papers.length
              ? "All papers are submitted. Publishing makes the results visible and read-only, and fixes the grading scale used."
              : `${e.papers.length - submitted} paper${e.papers.length - submitted === 1 ? " is" : "s are"} not submitted yet, so publishing will be refused.`,
          reasonRequired: false,
        }]
      : []),
    ...(e.canPublish && e.status === "PUBLISHED"
      ? [{ action: "reopen", label: "Reopen results", explain: "Results go back to marking so mistakes can be corrected. Return the papers that need changes. The reason is recorded.", reasonRequired: true }]
      : []),
  ];

  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-slate-900">
              {e.name} <ExamStatusBadge status={e.status} label={EXAM_STATUS_LABEL[e.status]} />
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {e.branch.name} <span className="font-mono text-xs">{e.branch.code}</span> · {e.year.name} · {e.term.name}
              {e.startsOn && ` · ${e.endsOn && e.endsOn !== e.startsOn ? fmtRange(e.startsOn, e.endsOn) : fmtDay(e.startsOn)}`}
              {e.weight && ` · ${e.weight}% of the term result`}
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-semibold tabular-nums text-slate-900">
              {submitted}<span className="text-base font-normal text-slate-500"> / {e.papers.length}</span>
            </p>
            <p className="text-xs text-slate-500">papers submitted</p>
          </div>
        </div>

        {e.year.status === "CLOSED" && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            {e.year.name} is closed, so this exam is read-only.
          </p>
        )}

        {actions.length > 0 && (
          <div className="mt-5 max-w-xl">
            <DecisionForm submit={examWorkflowAction.bind(null, e.id)} actions={actions} group="exam-workflow" />
          </div>
        )}

        {editable && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-sky-800">Edit exam details</summary>
            <div className="mt-3 space-y-3">
              <ActionForm action={updateExamAction.bind(null, e.id)} submitLabel="Save exam" labels={EXAM_LABELS} buttonClass={smallButton} inline>
                <Field id="exam-name" label="Exam name" name="name" required maxLength={120} defaultValue={e.name} className="min-w-44 flex-1" />
                <Field id="exam-weight" label="Weight %" name="weight" type="number" min={1} max={100} defaultValue={e.weight ?? ""} className="w-28" />
                <Field id="exam-starts" label="Starts" name="startsOn" type="date" defaultValue={e.startsOn ?? ""} min={e.term.startsOn} max={e.term.endsOn} className="w-40" />
                <Field id="exam-ends" label="Ends" name="endsOn" type="date" defaultValue={e.endsOn ?? ""} min={e.term.startsOn} max={e.term.endsOn} className="w-40" />
              </ActionForm>
              {e.status === "SETUP" && e.papers.every((p) => p.entered === 0) && (
                <ActionForm action={deleteExamAction.bind(null, e.id)} submitLabel="Remove exam" buttonClass={smallButton} className="">
                  <span className="sr-only">Remove {e.name}</span>
                </ActionForm>
              )}
            </div>
          </details>
        )}
      </section>

      <section aria-labelledby="papers-heading" className="rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 id="papers-heading" className="font-semibold text-slate-900">Papers</h2>
          <p className="text-xs text-slate-500">One paper per class and course. Marks are entered and submitted paper by paper.</p>
        </div>
        {byClass.size === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-600">No papers yet{editable ? ". Add them below." : "."}</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {[...byClass.values()].map((c) => (
              <div key={c.id} className="px-5 py-4 sm:px-6">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-medium text-slate-900">{c.name}</h3>
                  {showResults && (
                    <Link href={`/exams/${e.id}/results/${c.id}`} className="inline-flex items-center gap-1 text-sm font-medium text-sky-800 underline-offset-2 hover:underline">
                      <FileText aria-hidden className="h-4 w-4" /> {e.status === "PUBLISHED" ? "Result sheet" : "Provisional results"}
                    </Link>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-slate-500">
                      <tr>
                        <th scope="col" className="py-2 pr-3 font-medium">Course</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Max</th>
                        <th scope="col" className="px-3 py-2 font-medium">Sitting</th>
                        <th scope="col" className="px-3 py-2 font-medium">Status</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Marks entered</th>
                        <th scope="col" className="py-2 pl-3"><span className="sr-only">Open</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {c.papers.map((p) => (
                        <tr key={p.id} className="align-top">
                          <td className="py-2 pr-3">
                            <span className="font-mono text-xs text-slate-500">{p.courseCode}</span> <span className="text-slate-900">{p.courseName}</span>
                            {editable && p.status === "DRAFT" && (
                              <details className="mt-1">
                                <summary className="cursor-pointer text-xs font-medium text-sky-800">Edit paper</summary>
                                <div className="mt-2 space-y-2">
                                  <ActionForm action={updatePaperAction.bind(null, p.id)} submitLabel="Save" labels={PAPER_LABELS} buttonClass={smallButton} inline>
                                    <Field id={`paper-${p.id}-max`} label="Max marks" name="maxMarks" type="number" min={1} max={1000} step="0.01" required defaultValue={p.maxMarks} className="w-28" />
                                    <Field id={`paper-${p.id}-sits`} label="Sitting date" name="sitsOn" type="date" defaultValue={p.sitsOn ?? ""} min={e.term.startsOn} max={e.term.endsOn} className="w-40" />
                                  </ActionForm>
                                  {p.entered === 0 && (
                                    <ActionForm action={removePaperAction.bind(null, p.id)} submitLabel="Remove paper" buttonClass={smallButton} className="">
                                      <span className="sr-only">Remove {p.courseName}</span>
                                    </ActionForm>
                                  )}
                                </div>
                              </details>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-700">{fmtMarks(p.maxMarks)}</td>
                          <td className="px-3 py-2 text-slate-700">{p.sitsOn ? fmtDay(p.sitsOn) : "—"}</td>
                          <td className="px-3 py-2"><PaperStatusBadge status={p.status} label={PAPER_STATUS_LABEL[p.status]} /></td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-700">{p.entered}</td>
                          <td className="py-2 pl-3 text-right">
                            <Link href={`/exams/${e.id}/papers/${p.id}`} className="inline-flex items-center gap-1 font-medium text-sky-800 underline-offset-2 hover:underline">
                              {e.canEnter && e.status === "MARKING" && p.status === "DRAFT" ? (<><PenLine aria-hidden className="h-3.5 w-3.5" /> Enter marks</>) : "View"}
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {editable && (
        <section aria-labelledby="add-papers" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="add-papers" className="font-semibold text-slate-900">Add papers</h2>
          {e.classes.length === 0 ? (
            <p className="mt-2 text-sm text-slate-600">
              No class of this branch in {e.year.name} has courses yet. Choose each class&apos;s courses on its page under{" "}
              <Link href="/academics/classes" className="text-sky-800 underline-offset-2 hover:underline">Academics → Classes</Link>.
            </p>
          ) : (
            <>
              <p className="mb-3 mt-1 text-sm text-slate-600">Pick a class, tick its courses, and give the maximum marks. Papers that already exist are skipped.</p>
              <div className="space-y-2">
                {e.classes.map((c) => {
                  const fresh = c.courses.filter((k) => !k.hasPaper);
                  return (
                    <details key={c.id} name="add-papers" className="group rounded-xl border border-slate-200">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-sky-50 group-open:rounded-b-none group-open:bg-sky-50">
                        {c.name}
                        <span className="text-xs font-normal text-slate-500">
                          {fresh.length === 0 ? "every course has a paper" : `${fresh.length} of ${c.courses.length} course${c.courses.length === 1 ? "" : "s"} without a paper`}
                        </span>
                      </summary>
                      <div className="border-t border-slate-200 p-4">
                        <ActionForm action={addPapersAction.bind(null, e.id)} submitLabel="Add papers" labels={PAPER_LABELS} buttonClass={smallButton}>
                          <input type="hidden" name="classId" value={c.id} />
                          <fieldset>
                            <legend className="mb-2 text-sm font-medium text-slate-800">Courses</legend>
                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                              {c.courses.map((k) => (
                                <label key={k.id} className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm ring-1 ring-slate-200 ${k.hasPaper ? "opacity-60" : "hover:bg-sky-50/60"}`}>
                                  <input type="checkbox" name="courseId" value={k.id} defaultChecked={!k.hasPaper} disabled={k.hasPaper} className="h-4 w-4 rounded border-slate-300 text-cyan-700" />
                                  <span>
                                    <span className="font-mono text-xs text-slate-500">{k.code}</span> {k.name}
                                    {k.hasPaper && <span className="block text-xs text-slate-500">Already has a paper</span>}
                                  </span>
                                </label>
                              ))}
                            </div>
                          </fieldset>
                          <div className="flex flex-wrap gap-3">
                            <Field id={`add-${c.id}-max`} label="Maximum marks" name="maxMarks" type="number" min={1} max={1000} step="0.01" required defaultValue={100} className="w-36" />
                            <Field id={`add-${c.id}-sits`} label="Sitting date" name="sitsOn" type="date" min={e.term.startsOn} max={e.term.endsOn} className="w-44" />
                          </div>
                        </ActionForm>
                      </div>
                    </details>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
