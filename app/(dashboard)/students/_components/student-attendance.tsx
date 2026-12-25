import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { studentAttendance } from "@/src/modules/attendance/registers";
import { ATTENDANCE_LABEL, ATTENDANCE_STATUSES, attendanceRate, canViewAttendance, fmtRate } from "@/src/modules/attendance/rules";
import type { AttendanceStatus } from "@/src/shared/db/schema";

const PILL: Record<AttendanceStatus, string> = {
  PRESENT: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  ABSENT: "bg-amber-50 text-amber-800 ring-amber-200",
  LATE: "bg-sky-50 text-sky-800 ring-sky-200",
  EXCUSED: "bg-slate-100 text-slate-700 ring-slate-200",
};
const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Submitted attendance for one student: per academic year, plus recent absences. */
export async function StudentAttendance({ access, studentId, branchId }: { access: Access; studentId: string; branchId: string }) {
  if (!canViewAttendance(access, branchId)) return null;
  const { years, recent } = await studentAttendance(studentId);

  return (
    <section aria-labelledby="attendance-heading" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="attendance-heading" className="flex items-center gap-2 font-semibold text-slate-900">
        <CalendarCheck aria-hidden className="h-4 w-4 text-teal-700" /> Attendance
      </h2>
      {years.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">No submitted registers include this student yet.</p>
      ) : (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Academic year</th>
                  {ATTENDANCE_STATUSES.map((s) => (
                    <th key={s} scope="col" className="px-3 py-2 text-right font-medium">{ATTENDANCE_LABEL[s]}</th>
                  ))}
                  <th scope="col" className="py-2 pl-3 text-right font-medium">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {years.map((y) => (
                  <tr key={y.yearId}>
                    <td className="py-2 pr-3 font-medium text-slate-900">{y.yearName}</td>
                    {ATTENDANCE_STATUSES.map((s) => (
                      <td key={s} className="px-3 py-2 text-right tabular-nums text-slate-700">{y.counts[s]}</td>
                    ))}
                    <td className="py-2 pl-3 text-right font-medium tabular-nums text-teal-800">{fmtRate(attendanceRate(y.counts))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {recent.length > 0 && (
            <div className="mt-4">
              <h3 className="text-xs font-medium text-slate-500">Recent days not present</h3>
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {recent.map((r, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className="w-28 tabular-nums text-slate-700">{fmtDay(r.day)}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${PILL[r.status]}`}>{ATTENDANCE_LABEL[r.status]}</span>
                    <span className="text-slate-600">{r.className}</span>
                    {r.note && <span className="text-slate-500">· {r.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-3 text-xs text-slate-500">
            Counts submitted registers only. <Link href="/attendance/reports" className="text-sky-800 underline-offset-2 hover:underline">Attendance reports</Link>
          </p>
        </>
      )}
    </section>
  );
}
