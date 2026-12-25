import "server-only";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  appUsers,
  branches,
  classSections,
  programs,
  studentEnrollments,
  students,
  terms,
  type AcademicYearStatus,
  type BranchStatus,
  type EnrollmentStatus,
} from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { can, type Access } from "@/src/modules/identity/rbac/policy";
import { canManageClasses } from "./rules";

/**
 * Enrollments (FUNCTIONAL_REQUIREMENTS §4, WORKFLOWS §3.5): a student is placed in a
 * class of their own branch for a term of the class's year. One current class per
 * student (unique index); capacity enforced under a class row lock; changes of class
 * end the old enrollment and open a new one, so history is preserved.
 */

export type EnrollResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error?: string; fieldErrors?: Partial<Record<string, string[]>> };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const fail = (error: string) => ({ ok: false as const, error });
const fieldFail = (field: string, message: string) => ({ ok: false as const, fieldErrors: { [field]: [message] } });
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const optionalDay = z.union([z.literal(""), z.iso.date({ error: "Use a valid date." })]).transform((v) => v || null);
const NO_CLASS = "This class does not exist or is outside your access.";
const NO_ENROLLMENT = "This enrollment does not exist or is outside your access.";

const today = async (tx: Tx) => (await tx.execute<{ d: string }>(sql`select current_date::text as d`)).rows[0]!.d;
const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });

/** Locks a class (serialising capacity checks) and checks the actor may enroll into it. */
async function lockClass(tx: Tx, access: Access, classId: string) {
  const [row] = await tx
    .select({ cls: classSections, branchStatus: branches.status, year: academicYears })
    .from(classSections)
    .innerJoin(branches, eq(branches.id, classSections.branchId))
    .innerJoin(academicYears, eq(academicYears.id, classSections.academicYearId))
    .where(eq(classSections.id, classId))
    .for("update", { of: classSections });
  if (!row || !can(access, "academics.view", row.cls.branchId)) return { error: NO_CLASS } as const;
  if (!canManageClasses(access, { id: row.cls.branchId, status: row.branchStatus })) {
    return { error: row.branchStatus !== "ACTIVE" ? "The branch is not active, so enrollments cannot change." : "You cannot enroll students in this class." } as const;
  }
  if (row.year.status === "CLOSED") return { error: "This class belongs to a closed year." } as const;
  return { cls: row.cls, year: row.year } as const;
}

const activeCount = async (tx: Tx, classId: string) =>
  (
    await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(studentEnrollments)
      .where(and(eq(studentEnrollments.classSectionId, classId), eq(studentEnrollments.status, "ACTIVE")))
  )[0]!.n;

/** The start date: as given (inside the term) or the later of the term start and today. */
async function startDate(tx: Tx, term: { name: string; startsOn: string; endsOn: string }, given: string | null) {
  if (given) {
    if (given < term.startsOn || given > term.endsOn) {
      return { error: fieldFail("startsOn", `Choose a date within ${term.name} (${fmtDay(term.startsOn)} – ${fmtDay(term.endsOn)}).`) };
    }
    return { day: given };
  }
  const now = await today(tx);
  if (now > term.endsOn) return { error: fieldFail("termId", `${term.name} has already ended. Give a start date within it.`) };
  return { day: now > term.startsOn ? now : term.startsOn };
}

/* ------------------------------------------------------------------ */
/* Enroll (one or many)                                               */
/* ------------------------------------------------------------------ */

export type EnrollSkip = { studentId: string; name: string; reason: string };

export async function enrollStudents(
  access: Access,
  input: { classId: string; termId: string; studentIds: string[]; startsOn?: string },
): Promise<EnrollResult<{ enrolled: number; skipped: EnrollSkip[] }>> {
  const ids = [...new Set(input.studentIds)].filter(isUuid).slice(0, 200);
  if (ids.length === 0) return fieldFail("studentId", "Choose at least one student.");
  if (!isUuid(input.classId)) return fail(NO_CLASS);
  if (!isUuid(input.termId)) return fieldFail("termId", "Choose the term.");
  const given = optionalDay.safeParse(input.startsOn ?? "");
  if (!given.success) return fieldFail("startsOn", "Use a valid date.");

  try {
    return await db.transaction(async (tx) => {
      const locked = await lockClass(tx, access, input.classId);
      if ("error" in locked) return fail(locked.error!);
      const { cls, year } = locked;
      const [term] = await tx.select().from(terms).where(and(eq(terms.id, input.termId), eq(terms.academicYearId, year.id)));
      if (!term) return fieldFail("termId", `Choose a term of ${year.name}.`);
      const start = await startDate(tx, term, given.data);
      if (start.error) return start.error;

      const rows = await tx.select().from(students).where(inArray(students.id, ids)).for("update");
      const current = await tx
        .select({ studentId: studentEnrollments.studentId, className: classSections.name })
        .from(studentEnrollments)
        .innerJoin(classSections, eq(classSections.id, studentEnrollments.classSectionId))
        .where(and(inArray(studentEnrollments.studentId, ids), eq(studentEnrollments.status, "ACTIVE")));
      const skipped: EnrollSkip[] = [];
      const ok: typeof rows = [];
      for (const id of ids) {
        const s = rows.find((r) => r.id === id);
        const name = s ? `${s.firstName} ${s.lastName}` : "Unknown student";
        if (!s || s.branchId !== cls.branchId) skipped.push({ studentId: id, name, reason: "not a student of this branch" });
        else if (s.status !== "ACTIVE") skipped.push({ studentId: id, name, reason: `student is ${s.status.toLowerCase()}` });
        else if (current.some((c) => c.studentId === id)) {
          skipped.push({ studentId: id, name, reason: `already in ${current.find((c) => c.studentId === id)!.className}` });
        } else ok.push(s);
      }
      if (ok.length === 0) {
        return fail(skipped.length === 1 ? `${skipped[0]!.name} cannot be enrolled: ${skipped[0]!.reason}.` : "None of the chosen students can be enrolled.");
      }
      if (cls.capacity !== null) {
        const left = cls.capacity - (await activeCount(tx, cls.id));
        if (ok.length > left) {
          return fail(left <= 0 ? `${cls.name} is full (${cls.capacity} places).` : `${cls.name} has only ${left} place${left === 1 ? "" : "s"} left.`);
        }
      }

      const inserted = await tx
        .insert(studentEnrollments)
        .values(ok.map((s) => ({ studentId: s.id, branchId: cls.branchId, classSectionId: cls.id, termId: term.id, startsOn: start.day!, createdBy: access.user.id })))
        .returning({ id: studentEnrollments.id, studentId: studentEnrollments.studentId });
      for (const e of inserted) {
        await recordAudit(
          {
            action: "enrollment.created",
            entityType: "student",
            entityId: e.studentId,
            branchId: cls.branchId,
            actorUserId: access.user.id,
            metadata: { enrollmentId: e.id, class: cls.name, term: term.name, year: year.name, startsOn: start.day },
          },
          tx,
        );
      }
      return { ok: true, enrolled: inserted.length, skipped } as const;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") {
      return fail("One of these students was enrolled elsewhere at the same time. Reload and try again.");
    }
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Change class, end, cancel                                          */
/* ------------------------------------------------------------------ */

/** Locks an ACTIVE enrollment with its class and checks the actor may change it. */
async function lockEnrollment(tx: Tx, access: Access, enrollmentId: string) {
  const [e] = await tx.select().from(studentEnrollments).where(eq(studentEnrollments.id, enrollmentId)).for("update");
  if (!e || !can(access, "academics.view", e.branchId)) return { error: NO_ENROLLMENT } as const;
  if (e.status !== "ACTIVE") return { error: `This enrollment is already ${e.status.toLowerCase()}.` } as const;
  const locked = await lockClass(tx, access, e.classSectionId);
  if ("error" in locked) return { error: locked.error } as const;
  return { e, cls: locked.cls, year: locked.year } as const;
}

export async function changeClass(
  access: Access,
  enrollmentId: string,
  input: { classId: string; onDate?: string },
): Promise<EnrollResult<{ enrollmentId: string }>> {
  if (!isUuid(enrollmentId)) return fail(NO_ENROLLMENT);
  if (!isUuid(input.classId)) return fieldFail("classId", "Choose the new class.");
  const given = optionalDay.safeParse(input.onDate ?? "");
  if (!given.success) return fieldFail("onDate", "Use a valid date.");

  try {
    return await db.transaction(async (tx) => {
      const old = await lockEnrollment(tx, access, enrollmentId);
      if ("error" in old) return fail(old.error!);
      if (input.classId === old.e.classSectionId) return fieldFail("classId", "The student is already in this class.");
      const next = await lockClass(tx, access, input.classId);
      if ("error" in next) return fail(next.error!);
      if (next.cls.branchId !== old.e.branchId) return fieldFail("classId", "Moving to another branch needs a transfer.");
      if (next.year.id !== old.year.id) return fieldFail("classId", "Choose a class of the same academic year. End this enrollment to start a new year.");
      if (next.cls.capacity !== null && (await activeCount(tx, next.cls.id)) >= next.cls.capacity) {
        return fieldFail("classId", `${next.cls.name} is full.`);
      }
      const [term] = await tx.select().from(terms).where(eq(terms.id, old.e.termId));
      const day = given.data ?? (await today(tx));
      if (day < old.e.startsOn) return fieldFail("onDate", `The change cannot be before the current enrollment started (${fmtDay(old.e.startsOn)}).`);
      if (term && day > term.endsOn) return fieldFail("onDate", `${term.name} ends ${fmtDay(term.endsOn)}. End the enrollment instead.`);

      // History: the old placement ends the day of the change; the new one starts then.
      await tx
        .update(studentEnrollments)
        .set({ status: "COMPLETED", endsOn: day, endedBy: access.user.id, endReason: `Moved to ${next.cls.name}` })
        .where(eq(studentEnrollments.id, enrollmentId));
      const [created] = await tx
        .insert(studentEnrollments)
        .values({ studentId: old.e.studentId, branchId: old.e.branchId, classSectionId: next.cls.id, termId: old.e.termId, startsOn: day, createdBy: access.user.id })
        .returning({ id: studentEnrollments.id });
      await recordAudit(
        {
          action: "enrollment.class_changed",
          entityType: "student",
          entityId: old.e.studentId,
          branchId: old.e.branchId,
          actorUserId: access.user.id,
          metadata: { from: old.cls.name, to: next.cls.name, onDate: day, enrollmentId: created!.id },
        },
        tx,
      );
      return { ok: true, enrollmentId: created!.id } as const;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") return fail("The enrollment changed at the same time. Reload and try again.");
    throw e;
  }
}

export type EndKind = "complete" | "cancel";

/** Completes (end of term or leaving the class) or cancels (made in error) an enrollment. */
export async function endEnrollment(
  access: Access,
  enrollmentId: string,
  kind: EndKind,
  input: { reason?: string; endsOn?: string },
): Promise<EnrollResult> {
  if (!isUuid(enrollmentId)) return fail(NO_ENROLLMENT);
  if (kind !== "complete" && kind !== "cancel") return fail("Unknown action.");
  const note = input.reason?.trim().slice(0, 500) || null;
  if (kind === "cancel" && !note) return fieldFail("reason", "Explain why the enrollment is cancelled.");
  const given = optionalDay.safeParse(input.endsOn ?? "");
  if (!given.success) return fieldFail("endsOn", "Use a valid date.");

  return db.transaction(async (tx) => {
    const locked = await lockEnrollment(tx, access, enrollmentId);
    if ("error" in locked) return fail(locked.error!);
    const { e, cls } = locked;
    let day = given.data ?? (await today(tx));
    if (kind === "complete") {
      const [term] = await tx.select().from(terms).where(eq(terms.id, e.termId));
      if (!given.data && term && day > term.endsOn) day = term.endsOn; // finishing after the term: end on its last day
      if (day < e.startsOn) return fieldFail("endsOn", `The end cannot be before the start (${fmtDay(e.startsOn)}).`);
    } else {
      day = day < e.startsOn ? e.startsOn : day;
    }
    await tx
      .update(studentEnrollments)
      .set({
        status: kind === "complete" ? "COMPLETED" : "CANCELLED",
        endsOn: day,
        endedBy: access.user.id,
        endReason: note ?? (kind === "complete" ? "Completed" : null),
      })
      .where(eq(studentEnrollments.id, enrollmentId));
    await recordAudit(
      {
        action: kind === "complete" ? "enrollment.completed" : "enrollment.cancelled",
        entityType: "student",
        entityId: e.studentId,
        branchId: e.branchId,
        actorUserId: access.user.id,
        metadata: { enrollmentId, class: cls.name, endsOn: day, reason: note },
      },
      tx,
    );
    return { ok: true } as const;
  });
}

/**
 * Called by student status changes: a student who stops being active leaves their
 * class. A placement that has not started yet is cancelled instead of completed.
 */
export async function closeActiveEnrollment(tx: Tx, studentId: string, actorId: string, reason: string) {
  return tx
    .update(studentEnrollments)
    .set({
      status: sql`case when ${studentEnrollments.startsOn} > current_date then 'CANCELLED' else 'COMPLETED' end`,
      endsOn: sql`greatest(${studentEnrollments.startsOn}, current_date)`,
      endedBy: actorId,
      endReason: reason,
    })
    .where(and(eq(studentEnrollments.studentId, studentId), eq(studentEnrollments.status, "ACTIVE")))
    .returning({ id: studentEnrollments.id });
}

/* ------------------------------------------------------------------ */
/* Queries                                                            */
/* ------------------------------------------------------------------ */

export type RosterRow = {
  enrollmentId: string;
  studentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  startsOn: string;
  termName: string;
};

export type ClassDetail = {
  id: string;
  name: string;
  capacity: number | null;
  branch: { id: string; name: string; code: string; status: BranchStatus };
  year: { id: string; name: string; status: AcademicYearStatus };
  program: { code: string; name: string } | null;
  terms: { id: string; name: string; startsOn: string; endsOn: string }[];
  roster: RosterRow[];
  pastCount: number;
  canManage: boolean;
};

export async function getClassDetail(access: Access, classId: string): Promise<ClassDetail | null> {
  if (!isUuid(classId)) return null;
  const [row] = await db
    .select({
      cls: classSections,
      branch: { id: branches.id, name: branches.name, code: branches.code, status: branches.status },
      year: { id: academicYears.id, name: academicYears.name, status: academicYears.status },
      programCode: programs.code,
      programName: programs.name,
    })
    .from(classSections)
    .innerJoin(branches, eq(branches.id, classSections.branchId))
    .innerJoin(academicYears, eq(academicYears.id, classSections.academicYearId))
    .leftJoin(programs, eq(programs.id, classSections.programId))
    .where(eq(classSections.id, classId));
  if (!row || !can(access, "academics.view", row.cls.branchId)) return null;

  const [termRows, roster, [past]] = await Promise.all([
    db
      .select({ id: terms.id, name: terms.name, startsOn: terms.startsOn, endsOn: terms.endsOn })
      .from(terms)
      .where(eq(terms.academicYearId, row.year.id))
      .orderBy(asc(terms.startsOn)),
    db
      .select({
        enrollmentId: studentEnrollments.id,
        studentId: students.id,
        studentNumber: students.studentNumber,
        firstName: students.firstName,
        lastName: students.lastName,
        startsOn: studentEnrollments.startsOn,
        termName: terms.name,
      })
      .from(studentEnrollments)
      .innerJoin(students, eq(students.id, studentEnrollments.studentId))
      .innerJoin(terms, eq(terms.id, studentEnrollments.termId))
      .where(and(eq(studentEnrollments.classSectionId, classId), eq(studentEnrollments.status, "ACTIVE")))
      .orderBy(asc(students.lastName), asc(students.firstName)),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(studentEnrollments)
      .where(and(eq(studentEnrollments.classSectionId, classId), sql`${studentEnrollments.status} <> 'ACTIVE'`)),
  ]);

  return {
    id: row.cls.id,
    name: row.cls.name,
    capacity: row.cls.capacity,
    branch: row.branch,
    year: row.year,
    program: row.programCode ? { code: row.programCode, name: row.programName! } : null,
    terms: termRows,
    roster,
    pastCount: past?.n ?? 0,
    canManage: row.year.status !== "CLOSED" && canManageClasses(access, row.branch),
  };
}

/** Active students of the class's branch who are not in any class yet. */
export async function listEnrollableStudents(branchId: string, q = "", limit = 100) {
  const like = q.trim() ? `%${q.trim().slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return db
    .select({ id: students.id, studentNumber: students.studentNumber, firstName: students.firstName, lastName: students.lastName })
    .from(students)
    .leftJoin(studentEnrollments, and(eq(studentEnrollments.studentId, students.id), eq(studentEnrollments.status, "ACTIVE")))
    .where(
      and(
        eq(students.branchId, branchId),
        eq(students.status, "ACTIVE"),
        isNull(studentEnrollments.id),
        like
          ? or(ilike(students.studentNumber, like), ilike(sql`${students.firstName} || ' ' || ${students.lastName}`, like))
          : undefined,
      ),
    )
    .orderBy(asc(students.lastName), asc(students.firstName))
    .limit(limit);
}

export type StudentEnrollmentRow = {
  id: string;
  status: EnrollmentStatus;
  startsOn: string;
  endsOn: string | null;
  endReason: string | null;
  classId: string;
  className: string;
  termName: string;
  yearId: string;
  yearName: string;
  createdByName: string | null;
};

/** A student's placements, newest first (caller has checked the student is visible). */
export async function getStudentEnrollments(studentId: string): Promise<StudentEnrollmentRow[]> {
  return db
    .select({
      id: studentEnrollments.id,
      status: studentEnrollments.status,
      startsOn: studentEnrollments.startsOn,
      endsOn: studentEnrollments.endsOn,
      endReason: studentEnrollments.endReason,
      classId: classSections.id,
      className: classSections.name,
      termName: terms.name,
      yearId: academicYears.id,
      yearName: academicYears.name,
      createdByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${studentEnrollments.createdBy})`,
    })
    .from(studentEnrollments)
    .innerJoin(classSections, eq(classSections.id, studentEnrollments.classSectionId))
    .innerJoin(terms, eq(terms.id, studentEnrollments.termId))
    .innerJoin(academicYears, eq(academicYears.id, classSections.academicYearId))
    .where(eq(studentEnrollments.studentId, studentId))
    .orderBy(desc(studentEnrollments.startsOn), desc(studentEnrollments.createdAt))
    .limit(50);
}

export type PlacementOption = { classId: string; className: string; yearId: string; yearName: string; capacity: number | null; enrolled: number; terms: { id: string; name: string }[] };

/** Classes of a branch in open years, with their terms, for enrolling or moving a student. */
export async function listPlacementOptions(branchId: string): Promise<PlacementOption[]> {
  const rows = await db
    .select({
      classId: classSections.id,
      className: classSections.name,
      capacity: classSections.capacity,
      yearId: academicYears.id,
      yearName: academicYears.name,
      enrolled: sql<number>`(select count(*)::int from ${studentEnrollments} e where e.class_section_id = "class_sections"."id" and e.status = 'ACTIVE')`,
    })
    .from(classSections)
    .innerJoin(academicYears, eq(academicYears.id, classSections.academicYearId))
    .where(and(eq(classSections.branchId, branchId), inArray(academicYears.status, ["PLANNED", "ACTIVE"])))
    .orderBy(desc(academicYears.startsOn), asc(classSections.name));
  const yearIds = [...new Set(rows.map((r) => r.yearId))];
  const termRows = yearIds.length
    ? await db.select({ id: terms.id, name: terms.name, yearId: terms.academicYearId }).from(terms).where(inArray(terms.academicYearId, yearIds)).orderBy(asc(terms.startsOn))
    : [];
  return rows.map((r) => ({ ...r, terms: termRows.filter((t) => t.yearId === r.yearId).map(({ id, name }) => ({ id, name })) }));
}
