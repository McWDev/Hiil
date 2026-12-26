import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { ClipboardList } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { listAcademicYears } from "@/src/modules/academics/queries";
import { listExamBranches, listExams, listOpenTerms } from "@/src/modules/exams/queries";
import { EXAM_STATUS_LABEL, examScope } from "@/src/modules/exams/rules";
import { ActionForm } from "@/src/shared/ui/action-form";
import { SuccessAlert, inputClass } from "@/src/shared/ui/form";
import { Field, Select, fmtDay } from "@/app/(dashboard)/academics/_components/fields";
import { createExamAction } from "./actions";
import { ExamStatusBadge } from "./_components/exam-status";

export const metadata: Metadata = { title: "Examinations · HAMS" };

const LABELS = { branchId: "Branch", termId: "Term", name: "Exam name", weight: "Weight", startsOn: "Starts", endsOn: "Ends" };
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default function ExamsPage({ searchParams }: PageProps<"/exams">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Exams searchParams={searchParams} />
    </Suspense>
  );
}

async function Exams({ searchParams }: { searchParams: PageProps<"/exams">["searchParams"] }) {
  const access = await requireAccess();
  const scope = examScope(access);
  if (scope !== "all" && scope.length === 0) forbidden();
  const sp = await searchParams;
  const [branchList, years, openTerms] = await Promise.all([listExamBranches(access), listAcademicYears(), listOpenTerms()]);
  const branchId = branchList.some((b) => b.id === one(sp.branch)) ? one(sp.branch) : undefined;
  const current = years.find((y) => y.status === "ACTIVE") ?? years.find((y) => y.status === "PLANNED");
  const yearId = one(sp.year) === "all" ? undefined : years.some((y) => y.id === one(sp.year)) ? one(sp.year) : current?.id;
  const rows = await listExams(access, { branchId, yearId });
  const manageable = branchList.filter((b) => b.canManage);
  const showBranch = branchList.length > 1;

  return (
    <div className="space-y-6">
      {sp.deleted && <SuccessAlert>The exam was removed.</SuccessAlert>}

      {manageable.length > 0 && (
        <section aria-labelledby="new-exam" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="new-exam" className="font-semibold text-slate-900">New exam</h2>
          <p className="mb-4 mt-1 text-sm text-slate-600">
            An exam (e.g. Midterm, Final) belongs to one term. Next you add its papers: the courses of each class, with their maximum marks.
          </p>
          {openTerms.length === 0 ? (
            <p className="text-sm text-slate-600">Main Center must add a term to the academic calendar first.</p>
          ) : (
            <ActionForm action={createExamAction} submitLabel="Create exam" labels={LABELS} inline>
              {manageable.length === 1 ? (
                <input type="hidden" name="branchId" value={manageable[0]!.id} />
              ) : (
                <Select id="exam-new-branch" label="Branch" name="branchId" required placeholder="Choose…" defaultValue={branchId}
                  options={manageable.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` }))} />
              )}
              <Select id="exam-new-term" label="Term" name="termId" required placeholder="Choose…"
                options={openTerms.map((t) => ({ value: t.id, label: `${t.yearName} · ${t.name}` }))} />
              <Field id="exam-new-name" label="Exam name" name="name" required maxLength={120} placeholder="e.g. Midterm" className="min-w-44 flex-1" />
              <Field id="exam-new-weight" label="Weight %" name="weight" type="number" min={1} max={100} placeholder="Optional" className="w-28" />
              <Field id="exam-new-starts" label="Starts" name="startsOn" type="date" className="w-40" />
              <Field id="exam-new-ends" label="Ends" name="endsOn" type="date" className="w-40" />
            </ActionForm>
          )}
          {manageable.length === 1 && <p className="mt-3 text-xs text-slate-500">For {manageable[0]!.name}. Weight is the exam&apos;s share of the term result.</p>}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white">
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          {showBranch && (
            <div>
              <label htmlFor="f-branch" className="mb-1.5 block text-xs font-medium text-slate-600">Branch</label>
              <select id="f-branch" name="branch" defaultValue={branchId ?? ""} className={`${inputClass} w-auto`}>
                <option value="">All branches</option>
                {branchList.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="f-year" className="mb-1.5 block text-xs font-medium text-slate-600">Academic year</label>
            <select id="f-year" name="year" defaultValue={yearId ?? "all"} className={`${inputClass} w-auto`}>
              <option value="all">All years</option>
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Show</button>
        </form>

        {rows.length === 0 ? (
          <div className="px-5 py-14 text-center text-sm text-slate-600">
            <ClipboardList aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            No exams {yearId ? "in this year" : "yet"}.
          </div>
        ) : (
          <div className="overflow-x-auto p-2 sm:p-3">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th scope="col" className="px-3 py-2.5 font-medium">Exam</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Term</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Dates</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Papers submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((e) => (
                  <tr key={e.id} className="hover:bg-sky-50/40">
                    <td className="px-3 py-2.5">
                      <Link href={`/exams/${e.id}`} className="font-medium text-sky-800 underline-offset-2 hover:underline">{e.name}</Link>
                      <span className="block text-xs text-slate-500">
                        {showBranch && `${e.branchName}`}
                        {showBranch && e.weight ? " · " : ""}
                        {e.weight ? `${e.weight}% of term` : ""}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{e.yearName} · {e.termName}</td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {e.startsOn ? fmtDay(e.startsOn) : "—"}
                      {e.endsOn && e.endsOn !== e.startsOn ? ` – ${fmtDay(e.endsOn)}` : ""}
                    </td>
                    <td className="px-3 py-2.5"><ExamStatusBadge status={e.status} label={EXAM_STATUS_LABEL[e.status]} /></td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{e.papers ? `${e.submitted} / ${e.papers}` : "No papers"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
