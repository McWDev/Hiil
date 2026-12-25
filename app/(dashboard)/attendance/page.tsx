import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { CalendarX, ChevronLeft, ChevronRight } from "lucide-react";
import { requireAccess } from "@/src/modules/identity/rbac/access";
import { attendanceToday, listAttendanceBranches, listDay } from "@/src/modules/attendance/registers";
import { ATTENDANCE_LABEL, ATTENDANCE_STATUSES, addDays, attendanceScope, isIsoDay } from "@/src/modules/attendance/rules";
import { inputClass } from "@/src/shared/ui/form";

export const metadata: Metadata = { title: "Attendance · HAMS" };

const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Day searchParams={searchParams} />
    </Suspense>
  );
}

async function Day({ searchParams }: { searchParams: PageProps<"/attendance">["searchParams"] }) {
  const access = await requireAccess();
  const scope = attendanceScope(access);
  if (scope !== "all" && scope.length === 0) forbidden();
  const sp = await searchParams;
  const today = attendanceToday();
  const day = typeof sp.date === "string" && isIsoDay(sp.date) && sp.date <= today ? sp.date : today;
  const branchList = await listAttendanceBranches(scope);
  const branchId = branchList.some((b) => b.id === sp.branch) ? (sp.branch as string) : undefined;
  const rows = await listDay(access, day, scope, branchId);
  const showBranch = branchList.length > 1;
  const taken = rows.filter((r) => r.sessionStatus === "SUBMITTED").length;
  const q = (d: string) => `/attendance?date=${d}${branchId ? `&branch=${branchId}` : ""}`;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-4">
        <form className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="a-date" className="mb-1.5 block text-xs font-medium text-slate-600">Day</label>
            <input id="a-date" type="date" name="date" defaultValue={day} max={today} className={`${inputClass} w-auto`} />
          </div>
          {showBranch && (
            <div>
              <label htmlFor="a-branch" className="mb-1.5 block text-xs font-medium text-slate-600">Branch</label>
              <select id="a-branch" name="branch" defaultValue={branchId ?? ""} className={`${inputClass} w-auto`}>
                <option value="">All branches</option>
                {branchList.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                ))}
              </select>
            </div>
          )}
          <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Show</button>
        </form>
        <div className="flex items-center gap-2">
          <Link href={q(addDays(day, -1))} aria-label="Previous day" className="rounded-xl border border-slate-300 bg-white p-2.5 text-slate-600 hover:bg-slate-50">
            <ChevronLeft aria-hidden className="h-4 w-4" />
          </Link>
          {day < today ? (
            <Link href={q(addDays(day, 1))} aria-label="Next day" className="rounded-xl border border-slate-300 bg-white p-2.5 text-slate-600 hover:bg-slate-50">
              <ChevronRight aria-hidden className="h-4 w-4" />
            </Link>
          ) : (
            <span aria-hidden className="rounded-xl border border-slate-200 p-2.5 text-slate-300"><ChevronRight className="h-4 w-4" /></span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4 sm:px-6">
        <h2 className="font-semibold text-slate-900">
          {fmtDay(day)}
          {day === today && <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 align-middle text-xs font-medium text-sky-800 ring-1 ring-sky-200">Today</span>}
        </h2>
        {rows.length > 0 && <p className="text-sm text-slate-600">{taken} of {rows.length} registers submitted</p>}
      </div>

      {rows.length === 0 ? (
        <div className="px-5 py-14 text-center text-sm text-slate-600">
          <CalendarX aria-hidden className="mx-auto mb-2 h-6 w-6 text-slate-400" />
          No classes have a term on this day. Terms are set on the Academics calendar.
        </div>
      ) : (
        <div className="overflow-x-auto p-2 sm:p-3">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-medium">Class</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Register</th>
                {ATTENDANCE_STATUSES.map((s) => (
                  <th key={s} scope="col" className="px-3 py-2.5 text-right font-medium">{ATTENDANCE_LABEL[s]}</th>
                ))}
                <th scope="col" className="px-3 py-2.5"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.classId} className="hover:bg-sky-50/40">
                  <td className="px-3 py-2.5">
                    <span className="font-medium text-slate-900">{r.className}</span>
                    <span className="block text-xs text-slate-500">
                      {showBranch && `${r.branchName} · `}{r.roster} student{r.roster === 1 ? "" : "s"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    {r.sessionStatus === "SUBMITTED" ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">Submitted</span>
                    ) : r.sessionStatus === "DRAFT" ? (
                      <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800 ring-1 ring-sky-200">Draft</span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">Not taken</span>
                    )}
                  </td>
                  {ATTENDANCE_STATUSES.map((s) => (
                    <td key={s} className="px-3 py-2.5 text-right tabular-nums text-slate-700">{r.sessionStatus ? r.counts[s] : "—"}</td>
                  ))}
                  <td className="px-3 py-2.5 text-right">
                    <Link href={`/attendance/classes/${r.classId}?date=${day}`} className="font-medium text-sky-800 underline-offset-2 hover:underline">
                      {r.canRecord && r.sessionStatus !== "SUBMITTED" ? (r.sessionStatus ? "Continue" : "Take attendance") : "View"}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
