import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Info } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { classResults } from "@/src/modules/exams/queries";
import { fmtMarks, fmtPercent } from "@/src/modules/exams/rules";
import { PrintButton } from "../../../_components/print-button";

export const metadata: Metadata = { title: "Result sheet · HAMS" };

const fmtTime = (d: Date) => d.toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export default function ResultsPage({ params }: PageProps<"/exams/[id]/results/[classId]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <ResultsView params={params} />
    </Suspense>
  );
}

async function ResultsView({ params }: { params: PageProps<"/exams/[id]/results/[classId]">["params"] }) {
  const access = await requireAccess();
  const { id, classId } = await params;
  const r = await classResults(access, id, classId);
  if (!r) notFound();
  const withResult = r.students.filter((s) => s.percent !== null).length;

  return (
    <div className="space-y-6">
      <Link href={`/exams/${r.exam.id}`} className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-sky-800 print:hidden">
        <ArrowLeft aria-hidden className="h-4 w-4" /> {r.exam.name}
      </Link>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 print:border-0 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              {r.className} · {r.exam.name} results
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {r.branch.name} ({r.branch.code}) · {r.term.name}, {r.year.name}
              {r.exam.publishedAt && ` · published ${fmtTime(r.exam.publishedAt)}`}
            </p>
          </div>
          <PrintButton />
        </div>
        {r.provisional && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-sky-50 px-3.5 py-2.5 text-sm text-sky-900 ring-1 ring-sky-200">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            Provisional: these results are not published yet and may still change. Missing marks are shown as —.
          </p>
        )}

        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">Students</dt>
            <dd className="text-xl font-semibold tabular-nums text-slate-900">{r.students.length}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">Class average</dt>
            <dd className="text-xl font-semibold tabular-nums text-slate-900">{fmtPercent(r.average)}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">Passed</dt>
            <dd className="text-xl font-semibold tabular-nums text-slate-900">
              {r.passed}<span className="text-sm font-normal text-slate-500"> / {withResult}</span>
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">Courses</dt>
            <dd className="text-xl font-semibold tabular-nums text-slate-900">{r.papers.length}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white print:border-0">
        <div className="overflow-x-auto p-2 sm:p-3">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-medium">Rank</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Student</th>
                {r.papers.map((p) => (
                  <th key={p.id} scope="col" className="px-3 py-2.5 text-right font-medium" title={p.courseName}>
                    {p.courseCode}
                    <span className="block font-normal">/ {fmtMarks(p.maxMarks)}</span>
                  </th>
                ))}
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Total</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Average</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Grade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {r.students.map((s) => (
                <tr key={s.studentId}>
                  <td className="px-3 py-2 tabular-nums text-slate-700">{s.rank ?? "—"}</td>
                  <td className="px-3 py-2">
                    <Link href={`/students/${s.studentId}`} className="font-medium text-sky-800 underline-offset-2 hover:underline print:text-slate-900">{s.fullName}</Link>
                    <span className="block font-mono text-xs text-slate-500">{s.studentNumber}</span>
                  </td>
                  {r.papers.map((p) => {
                    const c = s.cells[p.id]!;
                    return (
                      <td key={p.id} className="px-3 py-2 text-right tabular-nums text-slate-700">
                        {c.absent ? <span className="text-amber-800">Abs</span> : c.marks !== null ? fmtMarks(c.marks) : "—"}
                        {c.grade && <span className="block text-xs text-slate-500">{c.grade}</span>}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-right tabular-nums text-slate-900">
                    {fmtMarks(s.total)}<span className="text-xs text-slate-500"> / {fmtMarks(s.totalMax)}</span>
                  </td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums text-slate-900">{fmtPercent(s.percent)}</td>
                  <td className="px-3 py-2">
                    {s.grade ? (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${s.grade.isPass ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"}`}>
                        {s.grade.grade}
                      </span>
                    ) : "—"}
                    {s.incomplete && !r.provisional && <span className="ml-1 text-xs text-slate-500">incomplete</span>}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-slate-200 text-xs text-slate-600">
              <tr>
                <td className="px-3 py-2" colSpan={2}>Course average</td>
                {r.papers.map((p) => (
                  <td key={p.id} className="px-3 py-2 text-right tabular-nums">{fmtPercent(p.average)}</td>
                ))}
                <td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          Grades: {r.scale.map((b) => `${b.grade} ≥ ${fmtMarks(b.minPercent)}%`).join(" · ")}. Absent counts as 0. Equal averages share a rank.
        </p>
      </section>
    </div>
  );
}
