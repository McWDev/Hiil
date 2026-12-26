import Link from "next/link";
import { ClipboardList } from "lucide-react";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { studentResults } from "@/src/modules/exams/queries";
import { fmtMarks, fmtPercent } from "@/src/modules/exams/rules";
import type { GradeBand } from "@/src/shared/db/schema";

function Grade({ band }: { band: GradeBand | null }) {
  if (!band) return <span className="text-slate-500">—</span>;
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${band.isPass ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"}`}>
      {band.grade}
    </span>
  );
}

/** Published exam results, term by term: the student's transcript. */
export async function StudentResults({ access, studentId, branchId }: { access: Access; studentId: string; branchId: string }) {
  const result = await studentResults(access, studentId, branchId);
  if (result === null) return null;

  return (
    <section aria-labelledby="results-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="results-heading" className="flex items-center gap-2 font-semibold text-slate-900">
        <ClipboardList aria-hidden className="h-4 w-4 text-cyan-700" /> Exam results
      </h2>
      {result.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">No published results yet.</p>
      ) : (
        <div className="mt-3 space-y-5">
          {result.map((t) => (
            <div key={t.termId}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-800">{t.yearName} · {t.termName}</h3>
                {t.weighted !== null && (
                  <p className="text-sm text-slate-700">
                    Term result <span className="font-semibold tabular-nums text-slate-900">{fmtPercent(t.weighted)}</span> <Grade band={t.weightedGrade} />
                  </p>
                )}
              </div>
              <div className="mt-2 space-y-3">
                {t.exams.map((e) => (
                  <div key={e.examId} className="rounded-xl ring-1 ring-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-sm">
                      <span>
                        <span className="font-medium text-slate-900">{e.name}</span>
                        <span className="text-slate-500"> · {e.className}{e.weight ? ` · ${e.weight}% of term` : ""}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="tabular-nums text-slate-700">{fmtMarks(e.total)} / {fmtMarks(e.totalMax)}</span>
                        <span className="font-semibold tabular-nums text-slate-900">{fmtPercent(e.percent)}</span>
                        <Grade band={e.grade} />
                      </span>
                    </div>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {e.lines.map((l) => (
                        <li key={l.courseCode} className="flex items-center justify-between gap-3 px-4 py-2">
                          <span>
                            <span className="font-mono text-xs text-slate-500">{l.courseCode}</span> <span className="text-slate-800">{l.courseName}</span>
                          </span>
                          <span className="flex items-center gap-3 tabular-nums text-slate-700">
                            {l.absent ? <span className="text-amber-800">Absent</span> : `${fmtMarks(l.marks ?? 0)} / ${fmtMarks(l.maxMarks)}`}
                            <span className="w-8 text-right font-medium text-slate-900">{l.grade ?? "—"}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="px-4 pb-2 text-right text-xs">
                      <Link href={`/exams/${e.examId}/results/${e.classId}`} className="text-sky-800 underline-offset-2 hover:underline">Class result sheet</Link>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <p className="text-xs text-slate-500">Only published results are shown. Absent counts as 0. The term result weighs each exam by its weight.</p>
        </div>
      )}
    </section>
  );
}
