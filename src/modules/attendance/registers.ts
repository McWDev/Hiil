import "server-only";
import { and, asc, eq, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  appUsers,
  attendanceRecords,
  attendanceSessions,
  branches,
  classSections,
  studentEnrollments,
  students,
  terms,
  type AcademicYearStatus,
  type AttendanceSessionStatus,
  type AttendanceStatus,
  type BranchStatus,
} from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { institution } from "@/src/shared/config";
import type { Access } from "@/src/modules/identity/rbac/policy";
import {
  canCorrectAttendance,
  canRecordAttendance,
  canViewAttendance,
  countStatuses,
  isAttendanceStatus,
  isIsoDay,
  isoDayIn,
  type Counts,
} from "./rules";

/**
 * Class registers (FUNCTIONAL_REQUIREMENTS §5, WORKFLOWS §4): one per class per day,
 * for the students enrolled in the class on that day. Saved as a draft, then
 * submitted; a submitted register changes only through a correction, which needs
 * attendance.correct and a reason and is audited student by student.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = Tx | typeof db;
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const NOT_FOUND = "This class does not exist or is outside your access.";

/** "Today" where the institution is, not where the server runs. */
export const attendanceToday = () => isoDayIn(institution.timeZone);

/** Students placed in the class on `day` (any enrollment that covers the day and was not cancelled). */
function rosterQuery(ex: Exec, classId: string, day: string) {
  return ex
    .selectDistinctOn([students.id], {
      studentId: students.id,
      studentNumber: students.studentNumber,
      fullName: students.fullName,
    })
    .from(studentEnrollments)
    .innerJoin(students, eq(students.id, studentEnrollments.studentId))
    .where(
      and(
        eq(studentEnrollments.classSectionId, classId),
        ne(studentEnrollments.status, "CANCELLED"),
        lte(studentEnrollments.startsOn, day),
        or(isNull(studentEnrollments.endsOn), gte(studentEnrollments.endsOn, day)),
      ),
    )
    .orderBy(students.id);
}

async function classContext(ex: Exec, classId: string) {
  const [row] = await ex
    .select({
      id: classSections.id,
      name: classSections.name,
      branch: { id: branches.id, name: branches.name, code: branches.code, status: branches.status },
      year: { id: academicYears.id, name: academicYears.name, status: academicYears.status },
    })
    .from(classSections)
    .innerJoin(branches, eq(branches.id, classSections.branchId))
    .innerJoin(academicYears, eq(academicYears.id, classSections.academicYearId))
    .where(eq(classSections.id, classId));
  return row ?? null;
}

const termOn = async (ex: Exec, yearId: string, day: string) =>
  (
    await ex
      .select({ id: terms.id, name: terms.name, startsOn: terms.startsOn, endsOn: terms.endsOn })
      .from(terms)
      .where(and(eq(terms.academicYearId, yearId), lte(terms.startsOn, day), gte(terms.endsOn, day)))
  )[0] ?? null;

/** Why a register cannot be taken on this day, or null. */
function dayProblem(day: string, today: string, term: unknown, yearStatus: AcademicYearStatus): string | null {
  if (day > today) return "Attendance can't be taken for a future day.";
  if (yearStatus === "CLOSED") return "This class belongs to a closed year, so its attendance is read-only.";
  if (!term) return "This day is not inside any term of the class's year.";
  return null;
}

/* ------------------------------------------------------------------ */
/* Read                                                               */
/* ------------------------------------------------------------------ */

export type RegisterRow = {
  studentId: string;
  studentNumber: string;
  fullName: string;
  status: AttendanceStatus | null;
  note: string | null;
  /** No longer in the class that day, but has a mark from before (kept, not required). */
  extra: boolean;
};

export type Register = {
  classId: string;
  className: string;
  branch: { id: string; name: string; code: string; status: BranchStatus };
  year: { id: string; name: string; status: AcademicYearStatus };
  day: string;
  today: string;
  term: { id: string; name: string } | null;
  session: {
    id: string;
    status: AttendanceSessionStatus;
    recordedByName: string | null;
    updatedAt: Date;
    submittedByName: string | null;
    submittedAt: Date | null;
  } | null;
  rows: RegisterRow[];
  counts: Counts;
  /** Why it cannot be taken (future day, no term, closed year); null when it can. */
  problem: string | null;
  /** May save the draft / submit. */
  canRecord: boolean;
  /** May change it after submission. */
  canCorrect: boolean;
};

export async function getRegister(access: Access, classId: string, day: string): Promise<Register | null> {
  if (!isUuid(classId) || !isIsoDay(day)) return null;
  const c = await classContext(db, classId);
  if (!c || !canViewAttendance(access, c.branch.id)) return null;
  const today = attendanceToday();
  const [term, roster, [session]] = await Promise.all([
    termOn(db, c.year.id, day),
    rosterQuery(db, classId, day),
    db
      .select({
        id: attendanceSessions.id,
        status: attendanceSessions.status,
        updatedAt: attendanceSessions.updatedAt,
        submittedAt: attendanceSessions.submittedAt,
        recordedByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${attendanceSessions.recordedBy})`,
        submittedByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${attendanceSessions.submittedBy})`,
      })
      .from(attendanceSessions)
      .where(and(eq(attendanceSessions.classSectionId, classId), eq(attendanceSessions.sessionDate, day))),
  ]);
  const marks = session
    ? await db
        .select({
          studentId: attendanceRecords.studentId,
          status: attendanceRecords.status,
          note: attendanceRecords.note,
          studentNumber: students.studentNumber,
          fullName: students.fullName,
        })
        .from(attendanceRecords)
        .innerJoin(students, eq(students.id, attendanceRecords.studentId))
        .where(eq(attendanceRecords.sessionId, session.id))
    : [];
  const byStudent = new Map(marks.map((m) => [m.studentId, m]));
  const rows: RegisterRow[] = [
    ...roster.map((r) => ({ ...r, status: byStudent.get(r.studentId)?.status ?? null, note: byStudent.get(r.studentId)?.note ?? null, extra: false })),
    ...marks
      .filter((m) => !roster.some((r) => r.studentId === m.studentId))
      .map((m) => ({ studentId: m.studentId, studentNumber: m.studentNumber, fullName: m.fullName, status: m.status, note: m.note, extra: true })),
  ].sort((a, b) => a.fullName.localeCompare(b.fullName));

  return {
    classId: c.id,
    className: c.name,
    branch: c.branch,
    year: c.year,
    day,
    today,
    term: term ? { id: term.id, name: term.name } : null,
    session: session ?? null,
    rows,
    counts: countStatuses(rows.flatMap((r) => (r.status ? [r.status] : []))),
    problem: dayProblem(day, today, term, c.year.status),
    canRecord: canRecordAttendance(access, c.branch),
    canCorrect: canCorrectAttendance(access, c.branch),
  };
}

/* ------------------------------------------------------------------ */
/* Save, submit, correct                                              */
/* ------------------------------------------------------------------ */

export type Mark = { studentId: string; status: string; note?: string };
export type SaveMode = "draft" | "submit" | "correct";
export type SaveResult =
  | { ok: true; status: AttendanceSessionStatus; changed: number }
  | { ok: false; error?: string; fieldErrors?: Partial<Record<"reason" | "marks", string[]>>; missing?: string[] };

const fail = (error: string): SaveResult => ({ ok: false, error });

export async function saveRegister(
  access: Access,
  classId: string,
  day: string,
  marks: Mark[],
  opts: { mode: SaveMode; reason?: string },
): Promise<SaveResult> {
  if (!isUuid(classId)) return fail(NOT_FOUND);
  if (!isIsoDay(day)) return fail("Choose a valid day.");
  if (!["draft", "submit", "correct"].includes(opts.mode)) return fail("Unknown action.");
  const reason = opts.reason?.trim().slice(0, 500) ?? "";
  if (opts.mode === "correct" && !reason) return { ok: false, fieldErrors: { reason: ["Explain why the submitted register is being changed."] } };

  // Last mark per student wins; statuses and notes are checked before touching the database.
  const wanted = new Map<string, { status: AttendanceStatus; note: string | null }>();
  for (const m of marks.slice(0, 2000)) {
    if (!isUuid(m.studentId)) continue;
    if (!isAttendanceStatus(m.status)) return { ok: false, fieldErrors: { marks: ["Choose present, absent, late or excused for each student."] } };
    wanted.set(m.studentId, { status: m.status, note: m.note?.trim().slice(0, 300) || null });
  }

  try {
    return await db.transaction(async (tx) => {
      // Lock the class row: registers of one class are saved one at a time.
      const [locked] = await tx.select({ id: classSections.id }).from(classSections).where(eq(classSections.id, classId)).for("update");
      const c = locked ? await classContext(tx, classId) : null;
      if (!c || !canViewAttendance(access, c.branch.id)) return fail(NOT_FOUND);
      const term = await termOn(tx, c.year.id, day);
      const problem = dayProblem(day, attendanceToday(), term, c.year.status);
      if (problem) return fail(problem);

      const [existing] = await tx
        .select()
        .from(attendanceSessions)
        .where(and(eq(attendanceSessions.classSectionId, classId), eq(attendanceSessions.sessionDate, day)));
      const submitted = existing?.status === "SUBMITTED";
      if (submitted && opts.mode !== "correct") return fail("This register was already submitted. Use a correction to change it.");
      if (!submitted && opts.mode === "correct") return fail("This register has not been submitted yet. Save it instead.");
      if (opts.mode === "correct" ? !canCorrectAttendance(access, c.branch) : !canRecordAttendance(access, c.branch)) {
        return fail(
          c.branch.status !== "ACTIVE"
            ? "The branch is not active, so attendance cannot change."
            : opts.mode === "correct"
              ? "Only people allowed to correct attendance can change a submitted register."
              : "You cannot take attendance in this branch.",
        );
      }

      const roster = await rosterQuery(tx, classId, day);
      const before = existing
        ? await tx.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, existing.id))
        : [];
      const allowed = new Set([...roster.map((r) => r.studentId), ...before.map((b) => b.studentId)]);
      if ([...wanted.keys()].some((id) => !allowed.has(id))) {
        return fail("The class list changed while you were working. Reload the page and try again.");
      }
      // A submitted register (or a submission) needs a mark for everyone in the class that day.
      if (opts.mode !== "draft") {
        const missing = roster.filter((r) => !wanted.has(r.studentId) && !before.some((b) => b.studentId === r.studentId));
        if (missing.length) {
          return { ok: false, error: `Mark every student before submitting (${missing.length} left).`, missing: missing.map((m) => m.studentId) };
        }
      }

      const session =
        existing ??
        (
          await tx
            .insert(attendanceSessions)
            .values({ branchId: c.branch.id, classSectionId: classId, termId: term!.id, sessionDate: day, recordedBy: access.user.id })
            .returning()
        )[0]!;

      const changes: { studentId: string; from: AttendanceStatus | null; to: AttendanceStatus }[] = [];
      for (const [studentId, m] of wanted) {
        const prev = before.find((b) => b.studentId === studentId);
        if (prev && prev.status === m.status && (prev.note ?? null) === m.note) continue;
        changes.push({ studentId, from: prev?.status ?? null, to: m.status });
      }
      if (changes.length) {
        await tx
          .insert(attendanceRecords)
          .values(
            changes.map((ch) => ({
              sessionId: session.id,
              studentId: ch.studentId,
              status: ch.to,
              note: wanted.get(ch.studentId)!.note,
              updatedBy: access.user.id,
            })),
          )
          .onConflictDoUpdate({
            target: [attendanceRecords.sessionId, attendanceRecords.studentId],
            set: { status: sql`excluded.status`, note: sql`excluded.note`, updatedBy: access.user.id, updatedAt: sql`now()` },
          });
      }
      if (opts.mode === "correct" && changes.length === 0) return fail("Nothing was changed.");

      const status: AttendanceSessionStatus = opts.mode === "draft" ? "DRAFT" : "SUBMITTED";
      await tx
        .update(attendanceSessions)
        .set({
          status,
          updatedAt: sql`now()`,
          ...(opts.mode === "submit" ? { submittedBy: access.user.id, submittedAt: sql`now()` } : {}),
        })
        .where(eq(attendanceSessions.id, session.id));

      const after = new Map(before.map((b) => [b.studentId, b.status]));
      for (const ch of changes) after.set(ch.studentId, ch.to);
      await recordAudit(
        {
          action: opts.mode === "correct" ? "attendance.corrected" : opts.mode === "submit" ? "attendance.submitted" : "attendance.saved",
          entityType: "attendance_session",
          entityId: session.id,
          branchId: c.branch.id,
          actorUserId: access.user.id,
          metadata: {
            classId,
            className: c.name,
            day,
            counts: countStatuses(after.values()),
            changed: changes.length,
            // Corrections list what changed for whom (ids and statuses only, no personal data).
            ...(opts.mode === "correct" ? { reason, changes: changes.slice(0, 200) } : {}),
          },
        },
        tx,
      );
      return { ok: true, status, changed: changes.length } as const;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") return fail("Someone else saved this register at the same time. Reload the page and try again.");
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Day overview and reports                                           */
/* ------------------------------------------------------------------ */

export type DayClass = {
  classId: string;
  className: string;
  branchId: string;
  branchName: string;
  roster: number;
  sessionStatus: AttendanceSessionStatus | null;
  counts: Counts;
  canRecord: boolean;
};

/** Every class whose year has a term on `day`, with that day's register status. */
export async function listDay(access: Access, day: string, branchIds: "all" | readonly string[], branchId?: string): Promise<DayClass[]> {
  if (!isIsoDay(day) || (branchIds !== "all" && branchIds.length === 0)) return [];
  const rows = await db
    .select({
      classId: classSections.id,
      className: classSections.name,
      branchId: branches.id,
      branchName: branches.name,
      branchStatus: branches.status,
      roster: sql<number>`(select count(distinct e.student_id)::int from ${studentEnrollments} e
        where e.class_section_id = "class_sections"."id" and e.status <> 'CANCELLED'
          and e.starts_on <= ${day} and (e.ends_on is null or e.ends_on >= ${day}))`,
      sessionStatus: sql<AttendanceSessionStatus | null>`(select s.status from ${attendanceSessions} s where s.class_section_id = "class_sections"."id" and s.session_date = ${day})`,
      present: sql<number>`(select count(*)::int from ${attendanceRecords} r join ${attendanceSessions} s on s.id = r.session_id where s.class_section_id = "class_sections"."id" and s.session_date = ${day} and r.status = 'PRESENT')`,
      absent: sql<number>`(select count(*)::int from ${attendanceRecords} r join ${attendanceSessions} s on s.id = r.session_id where s.class_section_id = "class_sections"."id" and s.session_date = ${day} and r.status = 'ABSENT')`,
      late: sql<number>`(select count(*)::int from ${attendanceRecords} r join ${attendanceSessions} s on s.id = r.session_id where s.class_section_id = "class_sections"."id" and s.session_date = ${day} and r.status = 'LATE')`,
      excused: sql<number>`(select count(*)::int from ${attendanceRecords} r join ${attendanceSessions} s on s.id = r.session_id where s.class_section_id = "class_sections"."id" and s.session_date = ${day} and r.status = 'EXCUSED')`,
    })
    .from(classSections)
    .innerJoin(branches, eq(branches.id, classSections.branchId))
    .innerJoin(academicYears, eq(academicYears.id, classSections.academicYearId))
    .where(
      and(
        branchIds === "all" ? undefined : inArray(classSections.branchId, [...branchIds]),
        branchId && isUuid(branchId) ? eq(classSections.branchId, branchId) : undefined,
        // Hand-qualified: a bare "id" inside the subquery would mean terms.id.
        sql`exists (select 1 from ${terms} t where t.academic_year_id = "academic_years"."id" and t.starts_on <= ${day} and t.ends_on >= ${day})`,
      ),
    )
    .orderBy(asc(branches.name), asc(classSections.name))
    .limit(500);
  return rows.map((r) => ({
    classId: r.classId,
    className: r.className,
    branchId: r.branchId,
    branchName: r.branchName,
    roster: r.roster,
    sessionStatus: r.sessionStatus,
    counts: { PRESENT: r.present, ABSENT: r.absent, LATE: r.late, EXCUSED: r.excused },
    canRecord: canRecordAttendance(access, { id: r.branchId, status: r.branchStatus }),
  }));
}

export type ReportFilter = { from: string; to: string; branchId?: string; classId?: string };
export type ClassSummary = { classId: string; className: string; branchName: string; registers: number; counts: Counts };
export type StudentSummary = { studentId: string; studentNumber: string; fullName: string; className: string; counts: Counts };

/** Submitted registers only: drafts are unfinished and would skew the figures. */
export async function attendanceReport(
  branchIds: "all" | readonly string[],
  f: ReportFilter,
): Promise<{ classes: ClassSummary[]; students: StudentSummary[]; total: Counts; registers: number }> {
  const empty = { classes: [], students: [], total: { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 }, registers: 0 };
  if (!isIsoDay(f.from) || !isIsoDay(f.to) || f.from > f.to || (branchIds !== "all" && branchIds.length === 0)) return empty;
  const where = and(
    eq(attendanceSessions.status, "SUBMITTED"),
    gte(attendanceSessions.sessionDate, f.from),
    lte(attendanceSessions.sessionDate, f.to),
    branchIds === "all" ? undefined : inArray(attendanceSessions.branchId, [...branchIds]),
    f.branchId && isUuid(f.branchId) ? eq(attendanceSessions.branchId, f.branchId) : undefined,
    f.classId && isUuid(f.classId) ? eq(attendanceSessions.classSectionId, f.classId) : undefined,
  );
  const n = (s: AttendanceStatus) => sql<number>`count(*) filter (where ${attendanceRecords.status} = ${s})::int`;
  const [classRows, studentRows] = await Promise.all([
    db
      .select({
        classId: classSections.id,
        className: classSections.name,
        branchName: branches.name,
        registers: sql<number>`count(distinct ${attendanceSessions.id})::int`,
        PRESENT: n("PRESENT"),
        ABSENT: n("ABSENT"),
        LATE: n("LATE"),
        EXCUSED: n("EXCUSED"),
      })
      .from(attendanceSessions)
      .innerJoin(classSections, eq(classSections.id, attendanceSessions.classSectionId))
      .innerJoin(branches, eq(branches.id, attendanceSessions.branchId))
      .leftJoin(attendanceRecords, eq(attendanceRecords.sessionId, attendanceSessions.id))
      .where(where)
      .groupBy(classSections.id, classSections.name, branches.name)
      .orderBy(asc(branches.name), asc(classSections.name))
      .limit(500),
    db
      .select({
        studentId: students.id,
        studentNumber: students.studentNumber,
        fullName: students.fullName,
        className: sql<string>`string_agg(distinct ${classSections.name}, ', ')`,
        PRESENT: n("PRESENT"),
        ABSENT: n("ABSENT"),
        LATE: n("LATE"),
        EXCUSED: n("EXCUSED"),
      })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
      .innerJoin(students, eq(students.id, attendanceRecords.studentId))
      .innerJoin(classSections, eq(classSections.id, attendanceSessions.classSectionId))
      .where(where)
      .groupBy(students.id, students.studentNumber, students.fullName)
      // Most absences first: the students who need following up.
      .orderBy(sql`count(*) filter (where ${attendanceRecords.status} = 'ABSENT') desc`, asc(students.fullName))
      .limit(200),
  ]);
  const counts = (r: Counts) => ({ PRESENT: r.PRESENT, ABSENT: r.ABSENT, LATE: r.LATE, EXCUSED: r.EXCUSED });
  const classes = classRows.map((r) => ({ classId: r.classId, className: r.className, branchName: r.branchName, registers: r.registers, counts: counts(r) }));
  const total = classes.reduce(
    (t, c) => ({ PRESENT: t.PRESENT + c.counts.PRESENT, ABSENT: t.ABSENT + c.counts.ABSENT, LATE: t.LATE + c.counts.LATE, EXCUSED: t.EXCUSED + c.counts.EXCUSED }),
    { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 } as Counts,
  );
  return {
    classes,
    students: studentRows.map((r) => ({ studentId: r.studentId, studentNumber: r.studentNumber, fullName: r.fullName, className: r.className, counts: counts(r) })),
    total,
    registers: classes.reduce((s, c) => s + c.registers, 0),
  };
}

/** One student's submitted marks per academic year (student page). */
export async function studentAttendance(studentId: string) {
  const n = (s: AttendanceStatus) => sql<number>`count(*) filter (where ${attendanceRecords.status} = ${s})::int`;
  const [rows, recent] = await Promise.all([
    db
      .select({ yearId: academicYears.id, yearName: academicYears.name, PRESENT: n("PRESENT"), ABSENT: n("ABSENT"), LATE: n("LATE"), EXCUSED: n("EXCUSED") })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
      .innerJoin(terms, eq(terms.id, attendanceSessions.termId))
      .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
      .where(and(eq(attendanceRecords.studentId, studentId), eq(attendanceSessions.status, "SUBMITTED")))
      .groupBy(academicYears.id, academicYears.name, academicYears.startsOn)
      .orderBy(sql`${academicYears.startsOn} desc`),
    db
      .select({ day: attendanceSessions.sessionDate, status: attendanceRecords.status, note: attendanceRecords.note, className: classSections.name })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
      .innerJoin(classSections, eq(classSections.id, attendanceSessions.classSectionId))
      .where(and(eq(attendanceRecords.studentId, studentId), eq(attendanceSessions.status, "SUBMITTED"), ne(attendanceRecords.status, "PRESENT")))
      .orderBy(sql`${attendanceSessions.sessionDate} desc`)
      .limit(10),
  ]);
  return {
    years: rows.map((r) => ({ yearId: r.yearId, yearName: r.yearName, counts: { PRESENT: r.PRESENT, ABSENT: r.ABSENT, LATE: r.LATE, EXCUSED: r.EXCUSED } as Counts })),
    recent,
  };
}

/** Branches the viewer may pick in the attendance filters. */
export async function listAttendanceBranches(branchIds: "all" | readonly string[]) {
  if (branchIds !== "all" && branchIds.length === 0) return [];
  return db
    .select({ id: branches.id, name: branches.name, code: branches.code })
    .from(branches)
    .where(and(inArray(branches.status, ["ACTIVE", "SUSPENDED"]), branchIds === "all" ? undefined : inArray(branches.id, [...branchIds])))
    .orderBy(asc(branches.name))
    .limit(500);
}
