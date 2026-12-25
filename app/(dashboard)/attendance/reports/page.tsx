import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { BarChart3, X } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { attendanceReport, attendanceToday, listAttendanceBranches } from "@/src/modules/attendance/registers";
import { ATTENDANCE_LABEL, ATTENDANCE_STATUSES, attendanceRate, attendanceScope, fmtRate, isIsoDay, type Counts } from "@/src/modules/attendance/rules";
import { inputClass } from "@/src/shared/ui/form";

export const metadata: Metadata = { title: "Attendance reports · HAMS" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ReportsPage({ searchParams }: PageProps<"/attendance/reports">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Report searchParams={searchParams} />
    </Suspense>
  );
}

function RateBar({ counts }: { counts: Counts }) {
  const rate = attendanceRate(counts);
  return (
    <div className="flex items-center justify-end gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100" aria-hidden>
        <div className="h-full rounded-full bg-teal-500" style={{ width: `${Math.round((rate ?? 0) * 100)}%` }} />
      </div>
      <span className="w-12 text-right tabular-nums text-slate-900">{fmtRate(rate)}</span>
    </div>
  );
}

async function Report({ searchParams }: { searchParams: PageProps<"/attendance/reports">["searchParams"] }) {
  const access = await requireAccess();
  const scope = attendanceScope(access);
  if (scope !== "all" && scope.length === 0) forbidden();
  const sp = await searchParams;
  const today = attendanceToday();
  const to = typeof sp.to === "string" && isIsoDay(sp.to) ? sp.to : today;
  const from = typeof sp.from === "string" && isIsoDay(sp.from) && sp.from <= to ? sp.from : `${to.slice(0, 8)}01`;
  const branchList = await listAttendanceBranches(scope);
  const branchId = branchList.some((b) => b.id === sp.branch) ? (sp.branch as string) : undefined;
  const classId = typeof sp.class === "string" && UUID.test(sp.class) ? sp.class : undefined;
  const report = await attendanceReport(scope, { from, to, branchId, classId });
  const showBranch = branchList.length > 1;
  const base = `/attendance/reports?from=${from}&to=${to}${branchId ? `&branch=${branchId}` : ""}`;
  const chosenClass = classId ? report.classes.find((c) => c.classId === classId) : undefined;
  const marks = ATTENDANCE_STATUSES.reduce((s, k) => s + report.total[k], 0);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <form className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="r-from" className="mb-1.5 block text-xs font-medium text-slate-600">From</label>
            <input id="r-from" type="date" name="from" defaultValue={from} max={today} className={`${inputClass} w-auto`} />
          </div>
          <div>
            <label htmlFor="r-to" className="mb-1.5 block text-xs font-medium text-slate-600">To</label>
            <input id="r-to" type="date" name="to" defaultValue={to} max={today} className={`${inputClass} w-auto`} />
          </div>
          {showBranch && (
            <div>
              <label htmlFor="r-branch" className="mb-1.5 block text-xs font-medium text-slate-600">Branch</label>
              <select id="r-branch" name="branch" defaultValue={branchId ?? ""} className={`${inputClass} w-auto`}>
                <option value="">All branches</option>
                {branchList.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                ))}
              </select>
            </div>
          )}
          {classId && <input type="hidden" name="class" value={classId} />}
          <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Show</button>
          {chosenClass && (
            <Link href={base} className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-100">
              Class: {chosenClass.className} <X aria-hidden className="h-3 w-3" /><span className="sr-only">Clear class filter</span>
            </Link>
          )}
        </form>
        <p className="mt-3 text-xs text-slate-500">Only submitted registers are counted. Rate = (present + late) ÷ (present + late + absent); excused days are left out.</p>
      </section>

      {report.registers === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-14 text-center text-sm text-slate-600">
          <BarChart3 aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
          No submitted registers in this period.
        </div>
      ) : (
        <>
          <section aria-label="Totals" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Attendance rate</p>
              <p className="mt-1 text-2xl font-semibold text-teal-800 tabular-nums">{fmtRate(attendanceRate(report.total))}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Registers</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{report.registers}</p>
            </div>
            {ATTENDANCE_STATUSES.map((s) => (
              <div key={s} className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">{ATTENDANCE_LABEL[s]}</p>
                <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{report.total[s]}</p>
                <p className="text-xs text-slate-500 tabular-nums">{marks ? Math.round((report.total[s] / marks) * 100) : 0}% of marks</p>
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white">
            <h2 className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900 sm:px-6">By class</h2>
            <div className="overflow-x-auto p-2 sm:p-3">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th scope="col" className="px-3 py-2.5 font-medium">Class</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Registers</th>
                    {ATTENDANCE_STATUSES.map((s) => (
                      <th key={s} scope="col" className="px-3 py-2.5 text-right font-medium">{ATTENDANCE_LABEL[s]}</th>
                    ))}
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.classes.map((c) => (
                    <tr key={c.classId} className="hover:bg-sky-50/40">
                      <td className="px-3 py-2.5">
                        <Link href={`${base}&class=${c.classId}`} className="font-medium text-sky-800 underline-offset-2 hover:underline">{c.className}</Link>
                        {showBranch && <span className="block text-xs text-slate-500">{c.branchName}</span>}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{c.registers}</td>
                      {ATTENDANCE_STATUSES.map((s) => (
                        <td key={s} className="px-3 py-2.5 text-right tabular-nums text-slate-700">{c.counts[s]}</td>
                      ))}
                      <td className="px-3 py-2.5"><RateBar counts={c.counts} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
              <h2 className="font-semibold text-slate-900">By student</h2>
              <p className="text-xs text-slate-500">Most absences first{report.students.length === 200 ? " · showing the first 200" : ""}.</p>
            </div>
            <div className="overflow-x-auto p-2 sm:p-3">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th scope="col" className="px-3 py-2.5 font-medium">Student</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Class</th>
                    {ATTENDANCE_STATUSES.map((s) => (
                      <th key={s} scope="col" className="px-3 py-2.5 text-right font-medium">{ATTENDANCE_LABEL[s]}</th>
                    ))}
                    <th scope="col" className="px-3 py-2.5 text-right font-medium">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.students.map((s) => (
                    <tr key={s.studentId} className="hover:bg-sky-50/40">
                      <td className="px-3 py-2.5">
                        <Link href={`/students/${s.studentId}`} className="font-medium text-sky-800 underline-offset-2 hover:underline">{s.fullName}</Link>
                        <span className="block font-mono text-xs text-slate-500">{s.studentNumber}</span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{s.className}</td>
                      {ATTENDANCE_STATUSES.map((k) => (
                        <td key={k} className="px-3 py-2.5 text-right tabular-nums text-slate-700">{s.counts[k]}</td>
                      ))}
                      <td className="px-3 py-2.5"><RateBar counts={s.counts} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
