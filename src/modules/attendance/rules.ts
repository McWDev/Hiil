/**
 * Attendance rules shared by the server (enforcement) and the UI. No database access.
 * FUNCTIONAL_REQUIREMENTS §5, WORKFLOWS §4.
 */
import type { AttendanceStatus } from "@/src/shared/db/schema";
import { canOperate, scopeFor, type Access, type BranchScope } from "@/src/modules/identity/rbac/policy";

export const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const satisfies readonly AttendanceStatus[];

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: "Present",
  ABSENT: "Absent",
  LATE: "Late",
  EXCUSED: "Excused",
};
/** One-letter keys for the register buttons. */
export const ATTENDANCE_SHORT: Record<AttendanceStatus, string> = { PRESENT: "P", ABSENT: "A", LATE: "L", EXCUSED: "E" };

export const isAttendanceStatus = (v: unknown): v is AttendanceStatus =>
  typeof v === "string" && (ATTENDANCE_STATUSES as readonly string[]).includes(v);

/** Take or edit a draft register: the branch must be active. */
export const canRecordAttendance = (access: Access, branch: { id: string; status: string }) =>
  canOperate(access, "attendance.record", branch.id, branch.status);
/** Change a submitted register (with a reason). */
export const canCorrectAttendance = (access: Access, branch: { id: string; status: string }) =>
  canOperate(access, "attendance.correct", branch.id, branch.status);

/** Branches whose attendance the viewer may see: people who record it or read reports. */
export function attendanceScope(access: Access): BranchScope {
  const a = scopeFor(access, "attendance.record");
  const b = scopeFor(access, "attendance.report");
  const c = scopeFor(access, "attendance.correct");
  if (a === "all" || b === "all" || c === "all") return "all";
  return [...new Set([...a, ...b, ...c])];
}
export const canViewAttendance = (access: Access, branchId: string) => {
  const s = attendanceScope(access);
  return s === "all" || s.includes(branchId);
};

export type Counts = Record<AttendanceStatus, number>;
export const emptyCounts = (): Counts => ({ PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 });

export function countStatuses(statuses: Iterable<AttendanceStatus>): Counts {
  const c = emptyCounts();
  for (const s of statuses) c[s]++;
  return c;
}

/**
 * Share of marks where the student was there (present or late), out of all marks
 * except excused ones. null when nothing counts yet.
 */
export function attendanceRate(c: Counts): number | null {
  const counted = c.PRESENT + c.LATE + c.ABSENT;
  return counted === 0 ? null : (c.PRESENT + c.LATE) / counted;
}
export const fmtRate = (r: number | null) => (r === null ? "—" : `${Math.round(r * 100)}%`);

/** "2026-12-25" in the given IANA time zone. */
export function isoDayIn(timeZone: string, at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** A real calendar day as "YYYY-MM-DD". */
export function isIsoDay(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Shift an ISO day by whole days. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
