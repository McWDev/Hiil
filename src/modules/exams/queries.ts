import "server-only";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  branches,
  classCourses,
  classSections,
  courses,
  examMarks,
  examPapers,
  exams,
  students,
  terms,
  type AcademicYearStatus,
  type BranchStatus,
  type ExamPaperStatus,
  type ExamStatus,
  type GradeBand,
} from "@/src/shared/db/schema";
import type { Access, BranchScope } from "@/src/modules/identity/rbac/policy";
import { isUuid, listGradeScale } from "./exams";
import { termRoster } from "./marks";
import { canEnterMarks, canManageExams, canPublishResults, canSeeUnpublished, canViewExams, examScope, gradeFor, percentOf, rankBy, weightedAverage } from "./rules";

const inScope = (scope: BranchScope) => (scope === "all" ? undefined : inArray(exams.branchId, [...scope]));

/* ------------------------------------------------------------------ */
/* Lists                                                              */
/* ------------------------------------------------------------------ */

export type ExamRow = {
  id: string;
  name: string;
  status: ExamStatus;
  weight: number | null;
  startsOn: string | null;
  endsOn: string | null;
  branchId: string;
  branchName: string;
  termName: string;
  yearId: string;
  yearName: string;
  papers: number;
  submitted: number;
};

export async function listExams(access: Access, f: { branchId?: string; yearId?: string } = {}): Promise<ExamRow[]> {
  const scope = examScope(access);
  if (scope !== "all" && scope.length === 0) return [];
  return db
    .select({
      id: exams.id,
      name: exams.name,
      status: exams.status,
      weight: exams.weight,
      startsOn: exams.startsOn,
      endsOn: exams.endsOn,
      branchId: branches.id,
      branchName: branches.name,
      termName: terms.name,
      yearId: academicYears.id,
      yearName: academicYears.name,
      papers: sql<number>`(select count(*)::int from ${examPapers} p where p.exam_id = "exams"."id")`,
      submitted: sql<number>`(select count(*)::int from ${examPapers} p where p.exam_id = "exams"."id" and p.status = 'SUBMITTED')`,
    })
    .from(exams)
    .innerJoin(branches, eq(branches.id, exams.branchId))
    .innerJoin(terms, eq(terms.id, exams.termId))
    .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
    .where(
      and(
        inScope(scope),
        f.branchId && isUuid(f.branchId) ? eq(exams.branchId, f.branchId) : undefined,
        f.yearId && isUuid(f.yearId) ? eq(terms.academicYearId, f.yearId) : undefined,
      ),
    )
    .orderBy(desc(terms.startsOn), asc(branches.name), asc(exams.name))
    .limit(500);
}

/** Branches the viewer may pick in exam filters and forms. */
export async function listExamBranches(access: Access) {
  const scope = examScope(access);
  if (scope !== "all" && scope.length === 0) return [];
  const rows = await db
    .select({ id: branches.id, name: branches.name, code: branches.code, status: branches.status })
    .from(branches)
    .where(and(inArray(branches.status, ["ACTIVE", "SUSPENDED"]), scope === "all" ? undefined : inArray(branches.id, [...scope])))
    .orderBy(asc(branches.name))
    .limit(500);
  return rows.map((b) => ({ ...b, canManage: canManageExams(access, b) }));
}

/** Terms of years that are not closed, newest first (for the new-exam form). */
export async function listOpenTerms() {
  return db
    .select({ id: terms.id, name: terms.name, startsOn: terms.startsOn, endsOn: terms.endsOn, yearId: academicYears.id, yearName: academicYears.name, yearStatus: academicYears.status })
    .from(terms)
    .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
    .where(ne(academicYears.status, "CLOSED"))
    .orderBy(desc(terms.startsOn))
    .limit(200);
}

/* ------------------------------------------------------------------ */
/* One exam                                                           */
/* ------------------------------------------------------------------ */

export type PaperRow = {
  id: string;
  classId: string;
  className: string;
  courseCode: string;
  courseName: string;
  maxMarks: number;
  sitsOn: string | null;
  status: ExamPaperStatus;
  entered: number;
};

export type ExamDetail = {
  id: string;
  name: string;
  status: ExamStatus;
  weight: number | null;
  startsOn: string | null;
  endsOn: string | null;
  publishedAt: Date | null;
  branch: { id: string; name: string; code: string; status: BranchStatus };
  term: { id: string; name: string; startsOn: string; endsOn: string };
  year: { id: string; name: string; status: AcademicYearStatus };
  papers: PaperRow[];
  /** Classes of the branch and year with their courses, for adding papers. */
  classes: { id: string; name: string; courses: { id: string; code: string; name: string; hasPaper: boolean }[] }[];
  canManage: boolean;
  canEnter: boolean;
  canPublish: boolean;
  /** May see marks and provisional results before publication. */
  seesUnpublished: boolean;
};

export async function getExam(access: Access, id: string): Promise<ExamDetail | null> {
  if (!isUuid(id)) return null;
  const [row] = await db
    .select({
      exam: exams,
      branch: { id: branches.id, name: branches.name, code: branches.code, status: branches.status },
      term: { id: terms.id, name: terms.name, startsOn: terms.startsOn, endsOn: terms.endsOn },
      year: { id: academicYears.id, name: academicYears.name, status: academicYears.status },
    })
    .from(exams)
    .innerJoin(branches, eq(branches.id, exams.branchId))
    .innerJoin(terms, eq(terms.id, exams.termId))
    .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
    .where(eq(exams.id, id));
  if (!row || !canViewExams(access, row.branch.id)) return null;
  const open = row.year.status !== "CLOSED";
  const canManage = open && canManageExams(access, row.branch);

  const [papers, classRows] = await Promise.all([
    db
      .select({
        id: examPapers.id,
        classId: classSections.id,
        className: classSections.name,
        courseCode: courses.code,
        courseName: courses.name,
        maxMarks: examPapers.maxMarks,
        sitsOn: examPapers.sitsOn,
        status: examPapers.status,
        entered: sql<number>`(select count(*)::int from ${examMarks} m where m.paper_id = "exam_papers"."id")`,
      })
      .from(examPapers)
      .innerJoin(classSections, eq(classSections.id, examPapers.classSectionId))
      .innerJoin(courses, eq(courses.id, examPapers.courseId))
      .where(eq(examPapers.examId, id))
      .orderBy(asc(classSections.name), asc(courses.code)),
    canManage && row.exam.status !== "PUBLISHED"
      ? db
          .select({ classId: classSections.id, className: classSections.name, courseId: courses.id, code: courses.code, name: courses.name })
          .from(classSections)
          .innerJoin(classCourses, eq(classCourses.classSectionId, classSections.id))
          .innerJoin(courses, eq(courses.id, classCourses.courseId))
          .where(and(eq(classSections.branchId, row.branch.id), eq(classSections.academicYearId, row.year.id)))
          .orderBy(asc(classSections.name), asc(courses.code))
      : Promise.resolve([]),
  ]);
  const has = new Set(papers.map((p) => `${p.classId}:${p.courseCode}`));
  const classes = new Map<string, ExamDetail["classes"][number]>();
  for (const r of classRows) {
    const c = classes.get(r.classId) ?? { id: r.classId, name: r.className, courses: [] };
    c.courses.push({ id: r.courseId, code: r.code, name: r.name, hasPaper: has.has(`${r.classId}:${r.code}`) });
    classes.set(r.classId, c);
  }
  return {
    id: row.exam.id,
    name: row.exam.name,
    status: row.exam.status,
    weight: row.exam.weight,
    startsOn: row.exam.startsOn,
    endsOn: row.exam.endsOn,
    publishedAt: row.exam.publishedAt,
    branch: row.branch,
    term: row.term,
    year: row.year,
    papers,
    classes: [...classes.values()],
    canManage,
    canEnter: open && canEnterMarks(access, row.branch),
    canPublish: open && canPublishResults(access, row.branch),
    seesUnpublished: canSeeUnpublished(access, row.branch.id),
  };
}

/* ------------------------------------------------------------------ */
/* Results                                                            */
/* ------------------------------------------------------------------ */

export type ResultCell = { marks: number | null; absent: boolean; percent: number | null; grade: string | null };
export type StudentResult = {
  studentId: string;
  studentNumber: string;
  fullName: string;
  cells: Record<string, ResultCell>; // by paper id
  total: number;
  totalMax: number;
  percent: number | null;
  grade: GradeBand | null;
  rank: number | null;
  /** Some papers have no mark for this student yet. */
  incomplete: boolean;
};
export type ClassResults = {
  exam: { id: string; name: string; status: ExamStatus; publishedAt: Date | null };
  className: string;
  branch: { name: string; code: string };
  term: { name: string };
  year: { name: string };
  provisional: boolean;
  scale: GradeBand[];
  papers: { id: string; courseCode: string; courseName: string; maxMarks: number; average: number | null }[];
  students: StudentResult[];
  passed: number;
  average: number | null;
};

/**
 * One class's result sheet for an exam. Absent counts as 0. Published exams use the
 * grading scale frozen at publication; before that, the current scale (provisional).
 */
export async function classResults(access: Access, examId: string, classId: string): Promise<ClassResults | null> {
  if (!isUuid(examId) || !isUuid(classId)) return null;
  const [row] = await db
    .select({
      exam: { id: exams.id, name: exams.name, status: exams.status, publishedAt: exams.publishedAt, gradeScale: exams.gradeScale },
      branch: { id: branches.id, name: branches.name, code: branches.code },
      term: { name: terms.name, startsOn: terms.startsOn, endsOn: terms.endsOn },
      year: { name: academicYears.name },
    })
    .from(exams)
    .innerJoin(branches, eq(branches.id, exams.branchId))
    .innerJoin(terms, eq(terms.id, exams.termId))
    .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
    .where(eq(exams.id, examId));
  if (!row || !canViewExams(access, row.branch.id)) return null;
  const published = row.exam.status === "PUBLISHED";
  if (!published && !canSeeUnpublished(access, row.branch.id)) return null;
  const [cls] = await db.select({ name: classSections.name }).from(classSections).where(eq(classSections.id, classId));
  if (!cls) return null;

  const papers = await db
    .select({ id: examPapers.id, courseCode: courses.code, courseName: courses.name, maxMarks: examPapers.maxMarks })
    .from(examPapers)
    .innerJoin(courses, eq(courses.id, examPapers.courseId))
    .where(and(eq(examPapers.examId, examId), eq(examPapers.classSectionId, classId)))
    .orderBy(asc(courses.code));
  if (!papers.length) return null;
  const [roster, marks, current] = await Promise.all([
    termRoster(db, classId, row.term),
    db
      .select({ paperId: examMarks.paperId, studentId: examMarks.studentId, marks: examMarks.marks, absent: examMarks.absent })
      .from(examMarks)
      .where(inArray(examMarks.paperId, papers.map((p) => p.id))),
    published && row.exam.gradeScale ? Promise.resolve(null) : listGradeScale(),
  ]);
  const scale = (published && row.exam.gradeScale) || current || [];

  // Students: the class this term, plus anyone with marks here who has since left.
  const people = new Map(roster.map((r) => [r.studentId, r]));
  const missingIds = [...new Set(marks.map((m) => m.studentId))].filter((id) => !people.has(id));
  if (missingIds.length) {
    const extra = await db.select({ studentId: students.id, studentNumber: students.studentNumber, fullName: students.fullName }).from(students).where(inArray(students.id, missingIds));
    for (const e of extra) people.set(e.studentId, e);
  }
  const key = (p: string, s: string) => `${p}:${s}`;
  const byKey = new Map(marks.map((m) => [key(m.paperId, m.studentId), m]));
  const totalMax = papers.reduce((s, p) => s + p.maxMarks, 0);

  const rows: StudentResult[] = [...people.values()]
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
    .map((s) => {
      const cells: Record<string, ResultCell> = {};
      let total = 0;
      let any = false;
      let incomplete = false;
      for (const p of papers) {
        const m = byKey.get(key(p.id, s.studentId));
        if (!m) {
          incomplete = true;
          cells[p.id] = { marks: null, absent: false, percent: null, grade: null };
          continue;
        }
        any = true;
        const got = m.absent ? 0 : (m.marks ?? 0);
        total += got;
        const pct = percentOf(got, p.maxMarks);
        cells[p.id] = { marks: m.marks, absent: m.absent, percent: pct, grade: gradeFor(pct, scale)?.grade ?? null };
      }
      const percent = any ? percentOf(total, totalMax) : null;
      return { ...s, cells, total, totalMax, percent, grade: gradeFor(percent, scale), rank: null, incomplete };
    });
  const ranks = rankBy(rows, (r) => r.percent);
  for (const r of rows) r.rank = ranks.get(r) ?? null;

  const withResult = rows.filter((r) => r.percent !== null);
  return {
    exam: { id: row.exam.id, name: row.exam.name, status: row.exam.status, publishedAt: row.exam.publishedAt },
    className: cls.name,
    branch: { name: row.branch.name, code: row.branch.code },
    term: { name: row.term.name },
    year: { name: row.year.name },
    provisional: !published,
    scale,
    papers: papers.map((p) => {
      const got = rows.map((r) => r.cells[p.id]!).filter((c) => c.percent !== null);
      return { ...p, average: got.length ? got.reduce((s, c) => s + c.percent!, 0) / got.length : null };
    }),
    students: rows,
    passed: withResult.filter((r) => r.grade?.isPass).length,
    average: withResult.length ? withResult.reduce((s, r) => s + r.percent!, 0) / withResult.length : null,
  };
}

export type StudentExam = {
  examId: string;
  name: string;
  weight: number | null;
  publishedAt: Date | null;
  className: string;
  classId: string;
  lines: { courseCode: string; courseName: string; marks: number | null; absent: boolean; maxMarks: number; percent: number; grade: string | null }[];
  total: number;
  totalMax: number;
  percent: number;
  grade: GradeBand | null;
};
export type StudentTerm = { termId: string; termName: string; yearName: string; exams: StudentExam[]; weighted: number | null; weightedGrade: GradeBand | null };

/** A student's published results, grouped by term (student page and transcript). */
export async function studentResults(access: Access, studentId: string, branchId: string): Promise<StudentTerm[] | null> {
  if (!canViewExams(access, branchId)) return null;
  const rows = await db
    .select({
      examId: exams.id,
      name: exams.name,
      weight: exams.weight,
      publishedAt: exams.publishedAt,
      gradeScale: exams.gradeScale,
      termId: terms.id,
      termName: terms.name,
      termStarts: terms.startsOn,
      yearName: academicYears.name,
      classId: classSections.id,
      className: classSections.name,
      courseCode: courses.code,
      courseName: courses.name,
      maxMarks: examPapers.maxMarks,
      marks: examMarks.marks,
      absent: examMarks.absent,
    })
    .from(examMarks)
    .innerJoin(examPapers, eq(examPapers.id, examMarks.paperId))
    .innerJoin(exams, eq(exams.id, examPapers.examId))
    .innerJoin(terms, eq(terms.id, exams.termId))
    .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
    .innerJoin(classSections, eq(classSections.id, examPapers.classSectionId))
    .innerJoin(courses, eq(courses.id, examPapers.courseId))
    .where(and(eq(examMarks.studentId, studentId), eq(exams.status, "PUBLISHED")))
    .orderBy(desc(terms.startsOn), asc(exams.publishedAt), asc(courses.code));

  const termsOut = new Map<string, StudentTerm>();
  const examsOut = new Map<string, StudentExam & { scale: GradeBand[] }>();
  for (const r of rows) {
    const t = termsOut.get(r.termId) ?? { termId: r.termId, termName: r.termName, yearName: r.yearName, exams: [], weighted: null, weightedGrade: null };
    termsOut.set(r.termId, t);
    let e = examsOut.get(r.examId);
    if (!e) {
      e = { examId: r.examId, name: r.name, weight: r.weight, publishedAt: r.publishedAt, className: r.className, classId: r.classId, lines: [], total: 0, totalMax: 0, percent: 0, grade: null, scale: r.gradeScale ?? [] };
      examsOut.set(r.examId, e);
      t.exams.push(e);
    }
    const got = r.absent ? 0 : (r.marks ?? 0);
    const pct = percentOf(got, r.maxMarks);
    e.lines.push({ courseCode: r.courseCode, courseName: r.courseName, marks: r.marks, absent: r.absent, maxMarks: r.maxMarks, percent: pct, grade: gradeFor(pct, e.scale)?.grade ?? null });
    e.total += got;
    e.totalMax += r.maxMarks;
  }
  for (const e of examsOut.values()) {
    e.percent = percentOf(e.total, e.totalMax);
    e.grade = gradeFor(e.percent, e.scale);
  }
  for (const t of termsOut.values()) {
    t.weighted = weightedAverage(t.exams.map((e) => ({ percent: e.percent, weight: e.weight })));
    const scale = t.exams.at(-1) ? examsOut.get(t.exams.at(-1)!.examId)!.scale : [];
    t.weightedGrade = gradeFor(t.weighted, scale);
  }
  return [...termsOut.values()];
}
