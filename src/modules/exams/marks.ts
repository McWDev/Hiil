import "server-only";
import { and, eq, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  appUsers,
  branches,
  classSections,
  courses,
  examMarks,
  examPapers,
  exams,
  studentEnrollments,
  students,
  terms,
  type AcademicYearStatus,
  type BranchStatus,
  type ExamPaperStatus,
  type ExamStatus,
} from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { canEnterMarks, canManageExams, canSeeUnpublished, canViewExams, parseMark } from "./rules";
import { isUuid } from "./exams";

/**
 * Mark entry (FUNCTIONAL_REQUIREMENTS §6): per paper, for the students placed in the
 * class during the exam's term. Saved as a draft, then submitted once every student
 * has marks or is marked absent. Marks never exceed the paper's maximum.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = Tx | typeof db;
const NO_PAPER = "This paper does not exist or is outside your access.";

/** Students in the class at any point of the term (enrollments not cancelled). */
export function termRoster(ex: Exec, classId: string, term: { startsOn: string; endsOn: string }) {
  return ex
    .selectDistinctOn([students.id], { studentId: students.id, studentNumber: students.studentNumber, fullName: students.fullName })
    .from(studentEnrollments)
    .innerJoin(students, eq(students.id, studentEnrollments.studentId))
    .where(
      and(
        eq(studentEnrollments.classSectionId, classId),
        ne(studentEnrollments.status, "CANCELLED"),
        lte(studentEnrollments.startsOn, term.endsOn),
        or(isNull(studentEnrollments.endsOn), gte(studentEnrollments.endsOn, term.startsOn)),
      ),
    )
    .orderBy(students.id);
}

async function paperContext(ex: Exec, paperId: string) {
  const [row] = await ex
    .select({
      paper: examPapers,
      exam: { id: exams.id, name: exams.name, status: exams.status, branchId: exams.branchId },
      branch: { id: branches.id, name: branches.name, code: branches.code, status: branches.status },
      term: { id: terms.id, name: terms.name, startsOn: terms.startsOn, endsOn: terms.endsOn },
      year: { id: academicYears.id, name: academicYears.name, status: academicYears.status },
      className: classSections.name,
      course: { id: courses.id, code: courses.code, name: courses.name },
    })
    .from(examPapers)
    .innerJoin(exams, eq(exams.id, examPapers.examId))
    .innerJoin(branches, eq(branches.id, exams.branchId))
    .innerJoin(terms, eq(terms.id, exams.termId))
    .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
    .innerJoin(classSections, eq(classSections.id, examPapers.classSectionId))
    .innerJoin(courses, eq(courses.id, examPapers.courseId))
    .where(eq(examPapers.id, paperId));
  return row ?? null;
}

export type MarkRow = {
  studentId: string;
  studentNumber: string;
  fullName: string;
  marks: number | null;
  absent: boolean;
  /** Has a mark but is no longer in the class this term (kept, not required). */
  extra: boolean;
};

export type PaperSheet = {
  id: string;
  examId: string;
  examName: string;
  examStatus: ExamStatus;
  status: ExamPaperStatus;
  maxMarks: number;
  sitsOn: string | null;
  classId: string;
  className: string;
  course: { id: string; code: string; name: string };
  branch: { id: string; name: string; code: string; status: BranchStatus };
  term: { name: string };
  year: { name: string; status: AcademicYearStatus };
  submittedByName: string | null;
  submittedAt: Date | null;
  rows: MarkRow[];
  entered: number;
  /** Marks may be typed now. */
  canEnter: boolean;
  /** May send a submitted paper back to draft. */
  canReturn: boolean;
  /** Why marks can't be entered now, or null. */
  problem: string | null;
};

export async function getPaperSheet(access: Access, paperId: string): Promise<PaperSheet | null> {
  if (!isUuid(paperId)) return null;
  const c = await paperContext(db, paperId);
  if (!c || !canViewExams(access, c.branch.id)) return null;
  const visible = c.exam.status === "PUBLISHED" || canSeeUnpublished(access, c.branch.id);
  const [roster, marks, [sub]] = await Promise.all([
    termRoster(db, c.paper.classSectionId, c.term),
    visible
      ? db
          .select({ studentId: examMarks.studentId, marks: examMarks.marks, absent: examMarks.absent, studentNumber: students.studentNumber, fullName: students.fullName })
          .from(examMarks)
          .innerJoin(students, eq(students.id, examMarks.studentId))
          .where(eq(examMarks.paperId, paperId))
      : Promise.resolve([]),
    c.paper.submittedBy ? db.select({ name: appUsers.fullName }).from(appUsers).where(eq(appUsers.id, c.paper.submittedBy)) : Promise.resolve([]),
  ]);
  const byStudent = new Map(marks.map((m) => [m.studentId, m]));
  const rows: MarkRow[] = [
    ...roster.map((r) => ({ ...r, marks: byStudent.get(r.studentId)?.marks ?? null, absent: byStudent.get(r.studentId)?.absent ?? false, extra: false })),
    ...marks
      .filter((m) => !roster.some((r) => r.studentId === m.studentId))
      .map((m) => ({ studentId: m.studentId, studentNumber: m.studentNumber, fullName: m.fullName, marks: m.marks, absent: m.absent, extra: true })),
  ].sort((a, b) => a.fullName.localeCompare(b.fullName));

  const problem =
    c.year.status === "CLOSED"
      ? "This exam belongs to a closed year, so its marks are read-only."
      : c.exam.status === "SETUP"
        ? "Marking has not been opened for this exam yet."
        : c.exam.status === "PUBLISHED"
          ? "The results are published. They can only change after the results are reopened."
          : c.paper.status === "SUBMITTED"
            ? "This paper has been submitted."
            : null;
  return {
    id: c.paper.id,
    examId: c.exam.id,
    examName: c.exam.name,
    examStatus: c.exam.status,
    status: c.paper.status,
    maxMarks: c.paper.maxMarks,
    sitsOn: c.paper.sitsOn,
    classId: c.paper.classSectionId,
    className: c.className,
    course: c.course,
    branch: c.branch,
    term: { name: c.term.name },
    year: { name: c.year.name, status: c.year.status },
    submittedByName: sub?.name ?? null,
    submittedAt: c.paper.submittedAt,
    rows: visible ? rows : [],
    entered: marks.length,
    canEnter: !problem && canEnterMarks(access, c.branch),
    canReturn: c.exam.status === "MARKING" && c.paper.status === "SUBMITTED" && c.year.status !== "CLOSED" && canManageExams(access, c.branch),
    problem,
  };
}

export type MarkEntry = { studentId: string; value: string; absent: boolean };
export type SaveMarksResult =
  | { ok: true; status: ExamPaperStatus; changed: number }
  | { ok: false; error?: string; rowErrors?: Record<string, string>; missing?: string[] };

const fail = (error: string): SaveMarksResult => ({ ok: false, error });

export async function saveMarks(access: Access, paperId: string, entries: MarkEntry[], mode: "draft" | "submit"): Promise<SaveMarksResult> {
  if (!isUuid(paperId)) return fail(NO_PAPER);
  if (mode !== "draft" && mode !== "submit") return fail("Unknown action.");
  try {
    return await db.transaction(async (tx) => {
      const [locked] = await tx.select({ id: examPapers.id }).from(examPapers).where(eq(examPapers.id, paperId)).for("update");
      const c = locked ? await paperContext(tx, paperId) : null;
      if (!c || !canViewExams(access, c.branch.id)) return fail(NO_PAPER);
      if (c.year.status === "CLOSED") return fail("This exam belongs to a closed year.");
      if (c.exam.status !== "MARKING") return fail(c.exam.status === "PUBLISHED" ? "The results are published. Reopen them first." : "Marking has not been opened yet.");
      if (c.paper.status === "SUBMITTED") return fail("This paper has been submitted. Ask the exam officer to return it.");
      if (!canEnterMarks(access, c.branch)) return fail(c.branch.status !== "ACTIVE" ? "The branch is not active." : "You cannot enter marks in this branch.");

      const roster = await termRoster(tx, c.paper.classSectionId, c.term);
      const before = await tx.select().from(examMarks).where(eq(examMarks.paperId, paperId));
      const allowed = new Set([...roster.map((r) => r.studentId), ...before.map((b) => b.studentId)]);

      // Last entry per student wins. Blank and not absent = no mark yet.
      const wanted = new Map<string, { marks: number | null; absent: boolean } | null>();
      const rowErrors: Record<string, string> = {};
      for (const e of entries.slice(0, 2000)) {
        if (!isUuid(e.studentId)) continue;
        if (!allowed.has(e.studentId)) return fail("The class list changed while you were working. Reload the page and try again.");
        if (e.absent) {
          wanted.set(e.studentId, { marks: null, absent: true });
          continue;
        }
        const m = parseMark(e.value, c.paper.maxMarks);
        if (m && "error" in m) rowErrors[e.studentId] = m.error;
        else wanted.set(e.studentId, m ? { marks: m.value, absent: false } : null);
      }
      if (Object.keys(rowErrors).length) return { ok: false, error: "Some marks need fixing.", rowErrors };

      const prev = new Map(before.map((b) => [b.studentId, b]));
      const upserts: { studentId: string; marks: number | null; absent: boolean }[] = [];
      const removals: string[] = [];
      for (const [studentId, w] of wanted) {
        const p = prev.get(studentId);
        if (w === null) {
          if (p) removals.push(studentId);
        } else if (!p || p.absent !== w.absent || p.marks !== w.marks) {
          upserts.push({ studentId, ...w });
        }
      }
      if (mode === "submit") {
        const after = new Set(before.map((b) => b.studentId));
        for (const u of upserts) after.add(u.studentId);
        for (const r of removals) after.delete(r);
        const missing = roster.filter((r) => !after.has(r.studentId)).map((r) => r.studentId);
        if (missing.length) return { ok: false, error: `Enter marks (or mark absent) for every student before submitting (${missing.length} left).`, missing };
      }

      if (upserts.length) {
        await tx
          .insert(examMarks)
          .values(upserts.map((u) => ({ paperId, studentId: u.studentId, marks: u.marks, absent: u.absent, updatedBy: access.user.id })))
          .onConflictDoUpdate({
            target: [examMarks.paperId, examMarks.studentId],
            set: { marks: sql`excluded.marks`, absent: sql`excluded.absent`, updatedBy: access.user.id, updatedAt: sql`now()` },
          });
      }
      if (removals.length) await tx.delete(examMarks).where(and(eq(examMarks.paperId, paperId), inArray(examMarks.studentId, removals)));
      if (mode === "submit") {
        await tx.update(examPapers).set({ status: "SUBMITTED", submittedBy: access.user.id, submittedAt: sql`now()` }).where(eq(examPapers.id, paperId));
      }
      const changed = upserts.length + removals.length;
      // Edits of marks that already existed are listed (ids and values only): the correction trail.
      const show = (m: { marks: number | null; absent: boolean } | undefined) => (!m ? null : m.absent ? "ABSENT" : m.marks);
      const edits = [
        ...upserts.filter((u) => prev.has(u.studentId)).map((u) => ({ studentId: u.studentId, from: show(prev.get(u.studentId)), to: show(u) })),
        ...removals.map((r) => ({ studentId: r, from: show(prev.get(r)), to: null })),
      ].slice(0, 200);
      if (changed || mode === "submit") {
        await recordAudit(
          {
            action: mode === "submit" ? "exam.paper_submitted" : "exam.marks_saved",
            entityType: "exam",
            entityId: c.exam.id,
            branchId: c.branch.id,
            actorUserId: access.user.id,
            metadata: { paperId, className: c.className, course: c.course.code, changed, ...(edits.length ? { edits } : {}) },
          },
          tx,
        );
      }
      return { ok: true, status: mode === "submit" ? "SUBMITTED" : "DRAFT", changed } as const;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") return fail("Someone else saved these marks at the same time. Reload the page and try again.");
    throw e;
  }
}
