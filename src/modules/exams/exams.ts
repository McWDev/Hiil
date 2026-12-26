import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import * as z from "zod";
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
  gradeBands,
  terms,
  type GradeBand,
} from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { canManageExams, canManageGrading, canPublishResults, canViewExams, fmtMarks, scaleProblem, sortScale } from "./rules";

/**
 * Exam setup and the result workflow (FUNCTIONAL_REQUIREMENTS §6, WORKFLOWS §5):
 * SETUP (add papers) → MARKING (marks entered and submitted per paper) → PUBLISHED
 * (read-only; the grading scale is frozen). Reopening a published exam needs
 * exams.results.publish and a reason. Every change is audited in its transaction.
 */

export type ExamFieldErrors = Partial<Record<string, string[]>>;
export type ExamResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error?: string; fieldErrors?: ExamFieldErrors };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const fail = (error: string) => ({ ok: false as const, error });
const fieldFail = (field: string, message: string) => ({ ok: false as const, fieldErrors: { [field]: [message] } });
export const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const unique = (e: unknown) => (e as { cause?: { code?: string } }).cause?.code === "23505";
export const NO_EXAM = "This exam does not exist or is outside your access.";
const NO_PAPER = "This paper does not exist or is outside your access.";

function parse<T extends z.ZodType>(schema: T, input: unknown): { data: z.output<T> } | { errors: ExamFieldErrors } {
  const r = schema.safeParse(input);
  return r.success ? { data: r.data } : { errors: z.flattenError(r.error).fieldErrors as ExamFieldErrors };
}

const optionalDay = z.union([z.literal(""), z.iso.date({ error: "Use a valid date." })]).transform((v) => v || null);
const ExamSchema = z
  .object({
    name: z.string().trim().min(2, { error: "Enter the exam name." }).max(120, { error: "Too long." }),
    weight: z
      .union([z.literal(""), z.coerce.number({ error: "Enter a number." }).int({ error: "Use a whole number." }).min(1, { error: "At least 1." }).max(100, { error: "At most 100." })])
      .transform((v) => (v === "" ? null : v)),
    startsOn: optionalDay,
    endsOn: optionalDay,
  })
  .refine((v) => !v.startsOn || !v.endsOn || v.endsOn >= v.startsOn, { error: "The end can't be before the start.", path: ["endsOn"] });
export type ExamInput = z.input<typeof ExamSchema>;

/** Dates of an exam (or paper) must fall inside its term. */
function outsideTerm(term: { name: string; startsOn: string; endsOn: string }, ...days: (string | null)[]) {
  return days.some((d) => d && (d < term.startsOn || d > term.endsOn)) ? `Choose dates within ${term.name} (${term.startsOn} – ${term.endsOn}).` : null;
}

/** Locks an exam with its branch, term and year, after checking the viewer may see it. */
async function lockExam(tx: Tx, access: Access, id: string) {
  if (!isUuid(id)) return null;
  const [row] = await tx
    .select({
      exam: exams,
      branch: { id: branches.id, status: branches.status },
      term: { id: terms.id, name: terms.name, startsOn: terms.startsOn, endsOn: terms.endsOn, yearId: terms.academicYearId },
      yearStatus: academicYears.status,
    })
    .from(exams)
    .innerJoin(branches, eq(branches.id, exams.branchId))
    .innerJoin(terms, eq(terms.id, exams.termId))
    .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
    .where(eq(exams.id, id))
    .for("update", { of: exams });
  if (!row || !canViewExams(access, row.branch.id)) return null;
  return row;
}
type LockedExam = NonNullable<Awaited<ReturnType<typeof lockExam>>>;

function manageProblem(access: Access, x: LockedExam): string | null {
  if (!canManageExams(access, x.branch)) return x.branch.status !== "ACTIVE" ? "The branch is not active, so its exams are read-only." : "You cannot set up exams in this branch.";
  if (x.yearStatus === "CLOSED") return "This exam belongs to a closed year.";
  return null;
}

const audit = (tx: Tx, access: Access, x: { id: string; branchId: string }, action: string, metadata: Record<string, unknown>) =>
  recordAudit({ action, entityType: "exam", entityId: x.id, branchId: x.branchId, actorUserId: access.user.id, metadata }, tx);

/* ------------------------------------------------------------------ */
/* Exams                                                              */
/* ------------------------------------------------------------------ */

export async function createExam(access: Access, input: ExamInput & { branchId: string; termId: string }): Promise<ExamResult<{ examId: string }>> {
  const p = parse(ExamSchema, input);
  const errors: ExamFieldErrors = "errors" in p ? { ...p.errors } : {};
  if (!isUuid(input.branchId)) errors.branchId = ["Choose the branch."];
  if (!isUuid(input.termId)) errors.termId = ["Choose the term."];
  if ("errors" in p || Object.keys(errors).length) return { ok: false, fieldErrors: errors };
  try {
    return await db.transaction(async (tx) => {
      const [b] = await tx.select().from(branches).where(eq(branches.id, input.branchId)).for("share");
      if (!b || !canManageExams(access, b)) return fieldFail("branchId", "You cannot set up exams in this branch. It must be active and one of yours.");
      const [t] = await tx
        .select({ id: terms.id, name: terms.name, startsOn: terms.startsOn, endsOn: terms.endsOn, yearStatus: academicYears.status })
        .from(terms)
        .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
        .where(eq(terms.id, input.termId));
      if (!t) return fieldFail("termId", "Choose the term.");
      if (t.yearStatus === "CLOSED") return fieldFail("termId", "This term belongs to a closed year.");
      const outside = outsideTerm(t, p.data.startsOn, p.data.endsOn);
      if (outside) return fieldFail("startsOn", outside);
      const [e] = await tx
        .insert(exams)
        .values({ ...p.data, branchId: b.id, termId: t.id, createdBy: access.user.id })
        .returning({ id: exams.id });
      await audit(tx, access, { id: e!.id, branchId: b.id }, "exam.created", { name: p.data.name, term: t.name, weight: p.data.weight });
      return { ok: true, examId: e!.id } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("name", "This branch already has an exam with that name in this term.");
    throw e;
  }
}

export async function updateExam(access: Access, id: string, input: ExamInput): Promise<ExamResult> {
  const p = parse(ExamSchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  try {
    return await db.transaction(async (tx) => {
      const x = await lockExam(tx, access, id);
      if (!x) return fail(NO_EXAM);
      const problem = manageProblem(access, x);
      if (problem) return fail(problem);
      if (x.exam.status === "PUBLISHED") return fail("Published exams can't be changed. Reopen the results first.");
      const outside = outsideTerm(x.term, p.data.startsOn, p.data.endsOn);
      if (outside) return fieldFail("startsOn", outside);
      const before = { name: x.exam.name, weight: x.exam.weight, startsOn: x.exam.startsOn, endsOn: x.exam.endsOn };
      const changed = (Object.keys(before) as (keyof typeof before)[]).filter((k) => before[k] !== p.data[k]);
      if (!changed.length) return { ok: true } as const;
      await tx.update(exams).set(p.data).where(eq(exams.id, id));
      await audit(tx, access, x.exam, "exam.updated", {
        before: Object.fromEntries(changed.map((k) => [k, before[k]])),
        after: Object.fromEntries(changed.map((k) => [k, p.data[k]])),
      });
      return { ok: true } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("name", "This branch already has an exam with that name in this term.");
    throw e;
  }
}

/** Removes an exam that is still being set up and has no marks. */
export async function deleteExam(access: Access, id: string): Promise<ExamResult> {
  return db.transaction(async (tx) => {
    const x = await lockExam(tx, access, id);
    if (!x) return fail(NO_EXAM);
    const problem = manageProblem(access, x);
    if (problem) return fail(problem);
    if (x.exam.status !== "SETUP") return fail("Only an exam that is still being set up can be removed.");
    const [m] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(examMarks)
      .innerJoin(examPapers, eq(examPapers.id, examMarks.paperId))
      .where(eq(examPapers.examId, id));
    if ((m?.n ?? 0) > 0) return fail("Marks have been entered for this exam, so it can't be removed.");
    await tx.delete(exams).where(eq(exams.id, id)); // papers go with it
    await audit(tx, access, x.exam, "exam.deleted", { name: x.exam.name });
    return { ok: true } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Papers (class × course)                                            */
/* ------------------------------------------------------------------ */

const maxMarks = z.coerce
  .number({ error: "Enter the maximum marks." })
  .positive({ error: "More than 0." })
  .max(1000, { error: "At most 1000." })
  .refine((n) => Math.round(n * 100) === n * 100, { error: "Use up to two decimals." });
const PaperSchema = z.object({ maxMarks, sitsOn: optionalDay });

/** Adds papers for one class: one per chosen course of the class. Existing papers are skipped. */
export async function addPapers(
  access: Access,
  examId: string,
  input: { classId: string; courseIds: string[]; maxMarks: string; sitsOn: string },
): Promise<ExamResult<{ added: number; skipped: number }>> {
  const p = parse(PaperSchema, input);
  const errors: ExamFieldErrors = "errors" in p ? { ...p.errors } : {};
  if (!isUuid(input.classId)) errors.classId = ["Choose the class."];
  const courseIds = [...new Set(input.courseIds.filter(isUuid))].slice(0, 100);
  if (!courseIds.length) errors.courseId = ["Tick at least one course."];
  if ("errors" in p || Object.keys(errors).length) return { ok: false, fieldErrors: errors };
  return db.transaction(async (tx) => {
    const x = await lockExam(tx, access, examId);
    if (!x) return fail(NO_EXAM);
    const problem = manageProblem(access, x);
    if (problem) return fail(problem);
    if (x.exam.status === "PUBLISHED") return fail("Published exams can't be changed. Reopen the results first.");
    const outside = outsideTerm(x.term, p.data.sitsOn);
    if (outside) return fieldFail("sitsOn", outside);
    const [c] = await tx.select().from(classSections).where(eq(classSections.id, input.classId));
    if (!c || c.branchId !== x.exam.branchId || c.academicYearId !== x.term.yearId) {
      return fieldFail("classId", "Choose a class of this branch and year.");
    }
    const taught = await tx
      .select({ id: courses.id })
      .from(classCourses)
      .innerJoin(courses, eq(courses.id, classCourses.courseId))
      .where(and(eq(classCourses.classSectionId, c.id), inArray(classCourses.courseId, courseIds)));
    if (taught.length !== courseIds.length) return fieldFail("courseId", "Choose courses taught in this class.");
    const added = await tx
      .insert(examPapers)
      .values(courseIds.map((courseId) => ({ examId, classSectionId: c.id, courseId, maxMarks: p.data.maxMarks, sitsOn: p.data.sitsOn })))
      .onConflictDoNothing()
      .returning({ id: examPapers.id });
    if (added.length) {
      await audit(tx, access, x.exam, "exam.papers_added", { className: c.name, papers: added.length, maxMarks: p.data.maxMarks });
    }
    return { ok: true, added: added.length, skipped: courseIds.length - added.length } as const;
  });
}

/** Locks a paper and its exam. */
async function lockPaper(tx: Tx, access: Access, paperId: string) {
  if (!isUuid(paperId)) return null;
  const [paper] = await tx.select().from(examPapers).where(eq(examPapers.id, paperId)).for("update");
  if (!paper) return null;
  const x = await lockExam(tx, access, paper.examId);
  return x ? { paper, x } : null;
}

const highestMark = async (tx: Tx, paperId: string) =>
  (await tx.select({ m: sql<number | null>`max(${examMarks.marks})::float8` }).from(examMarks).where(eq(examMarks.paperId, paperId)))[0]?.m ?? null;

export async function updatePaper(access: Access, paperId: string, input: { maxMarks: string; sitsOn: string }): Promise<ExamResult> {
  const p = parse(PaperSchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  return db.transaction(async (tx) => {
    const l = await lockPaper(tx, access, paperId);
    if (!l) return fail(NO_PAPER);
    const problem = manageProblem(access, l.x);
    if (problem) return fail(problem);
    if (l.x.exam.status === "PUBLISHED") return fail("Published exams can't be changed. Reopen the results first.");
    if (l.paper.status === "SUBMITTED") return fail("This paper was submitted. Return it to draft first.");
    const outside = outsideTerm(l.x.term, p.data.sitsOn);
    if (outside) return fieldFail("sitsOn", outside);
    const top = await highestMark(tx, paperId);
    if (top !== null && p.data.maxMarks < top) return fieldFail("maxMarks", `A student already has ${fmtMarks(top)} marks.`);
    if (l.paper.maxMarks === p.data.maxMarks && l.paper.sitsOn === p.data.sitsOn) return { ok: true } as const;
    await tx.update(examPapers).set(p.data).where(eq(examPapers.id, paperId));
    await audit(tx, access, l.x.exam, "exam.paper_updated", {
      paperId,
      before: { maxMarks: l.paper.maxMarks, sitsOn: l.paper.sitsOn },
      after: p.data,
    });
    return { ok: true } as const;
  });
}

export async function removePaper(access: Access, paperId: string): Promise<ExamResult> {
  return db.transaction(async (tx) => {
    const l = await lockPaper(tx, access, paperId);
    if (!l) return fail(NO_PAPER);
    const problem = manageProblem(access, l.x);
    if (problem) return fail(problem);
    if (l.x.exam.status === "PUBLISHED") return fail("Published exams can't be changed. Reopen the results first.");
    const [m] = await tx.select({ n: sql<number>`count(*)::int` }).from(examMarks).where(eq(examMarks.paperId, paperId));
    if ((m?.n ?? 0) > 0) return fail("Marks have been entered on this paper, so it can't be removed.");
    await tx.delete(examPapers).where(eq(examPapers.id, paperId));
    await audit(tx, access, l.x.exam, "exam.paper_removed", { paperId });
    return { ok: true } as const;
  });
}

/** Sends a submitted paper back to draft so its marks can be fixed before publication. */
export async function returnPaper(access: Access, paperId: string, reason: string): Promise<ExamResult> {
  const why = reason.trim().slice(0, 500);
  if (!why) return fieldFail("reason", "Say why the paper is being returned.");
  return db.transaction(async (tx) => {
    const l = await lockPaper(tx, access, paperId);
    if (!l) return fail(NO_PAPER);
    const problem = manageProblem(access, l.x);
    if (problem) return fail(problem);
    if (l.x.exam.status !== "MARKING") return fail(l.x.exam.status === "PUBLISHED" ? "Results are published. Reopen them first." : "Marking has not started.");
    if (l.paper.status !== "SUBMITTED") return fail("This paper is not submitted.");
    await tx.update(examPapers).set({ status: "DRAFT", submittedBy: null, submittedAt: null }).where(eq(examPapers.id, paperId));
    await audit(tx, access, l.x.exam, "exam.paper_returned", { paperId, reason: why });
    return { ok: true } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Workflow                                                           */
/* ------------------------------------------------------------------ */

/** SETUP → MARKING: teachers can now enter marks. */
export async function openMarking(access: Access, examId: string): Promise<ExamResult> {
  return db.transaction(async (tx) => {
    const x = await lockExam(tx, access, examId);
    if (!x) return fail(NO_EXAM);
    const problem = manageProblem(access, x);
    if (problem) return fail(problem);
    if (x.exam.status !== "SETUP") return fail("Marking is already open.");
    const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(examPapers).where(eq(examPapers.examId, examId));
    if (!n?.n) return fail("Add at least one paper first.");
    await tx.update(exams).set({ status: "MARKING" }).where(eq(exams.id, examId));
    await audit(tx, access, x.exam, "exam.marking_opened", { name: x.exam.name, papers: n.n });
    return { ok: true } as const;
  });
}

export const listGradeScale = async (ex: Tx | typeof db = db): Promise<GradeBand[]> =>
  sortScale(
    await ex.select({ grade: gradeBands.grade, minPercent: gradeBands.minPercent, remark: gradeBands.remark, isPass: gradeBands.isPass }).from(gradeBands).orderBy(asc(gradeBands.minPercent)),
  );

/** MARKING → PUBLISHED once every paper is submitted. Freezes the grading scale used. */
export async function publishExam(access: Access, examId: string): Promise<ExamResult> {
  return db.transaction(async (tx) => {
    const x = await lockExam(tx, access, examId);
    if (!x) return fail(NO_EXAM);
    if (!canPublishResults(access, x.branch)) return fail(x.branch.status !== "ACTIVE" ? "The branch is not active." : "Only people allowed to publish results can do this.");
    if (x.yearStatus === "CLOSED") return fail("This exam belongs to a closed year.");
    if (x.exam.status !== "MARKING") return fail(x.exam.status === "PUBLISHED" ? "The results are already published." : "Open marking first.");
    const [c] = await tx
      .select({ total: sql<number>`count(*)::int`, open: sql<number>`count(*) filter (where ${examPapers.status} <> 'SUBMITTED')::int` })
      .from(examPapers)
      .where(eq(examPapers.examId, examId));
    if (!c?.total) return fail("This exam has no papers.");
    if (c.open > 0) return fail(`${c.open} paper${c.open === 1 ? " is" : "s are"} not submitted yet.`);
    const scale = await listGradeScale(tx);
    const bad = scaleProblem(scale);
    if (bad) return fail(`The grading scale needs fixing first: ${bad}`);
    await tx.update(exams).set({ status: "PUBLISHED", gradeScale: scale, publishedBy: access.user.id, publishedAt: sql`now()` }).where(eq(exams.id, examId));
    await audit(tx, access, x.exam, "exam.published", { name: x.exam.name, papers: c.total });
    return { ok: true } as const;
  });
}

/** PUBLISHED → MARKING, with a reason. Papers stay submitted; return the ones that need fixing. */
export async function reopenExam(access: Access, examId: string, reason: string): Promise<ExamResult> {
  const why = reason.trim().slice(0, 500);
  if (!why) return fieldFail("reason", "Say why the results are being reopened.");
  return db.transaction(async (tx) => {
    const x = await lockExam(tx, access, examId);
    if (!x) return fail(NO_EXAM);
    if (!canPublishResults(access, x.branch)) return fail(x.branch.status !== "ACTIVE" ? "The branch is not active." : "Only people allowed to publish results can reopen them.");
    if (x.yearStatus === "CLOSED") return fail("This exam belongs to a closed year.");
    if (x.exam.status !== "PUBLISHED") return fail("The results are not published.");
    await tx.update(exams).set({ status: "MARKING", gradeScale: null, publishedBy: null, publishedAt: null }).where(eq(exams.id, examId));
    await audit(tx, access, x.exam, "exam.reopened", { name: x.exam.name, reason: why });
    return { ok: true } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Grading scale (institution-wide)                                   */
/* ------------------------------------------------------------------ */

export async function setGradeScale(access: Access, bands: GradeBand[]): Promise<ExamResult> {
  if (!canManageGrading(access)) return fail("Only Main Center can change the grading scale.");
  const clean = bands.map((b) => ({ grade: b.grade.trim().toUpperCase(), minPercent: b.minPercent, remark: b.remark?.trim().slice(0, 60) || null, isPass: b.isPass }));
  const problem = scaleProblem(clean);
  if (problem) return fail(problem);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('hams.grade_scale'))`);
    const before = await listGradeScale(tx);
    const same = JSON.stringify(before) === JSON.stringify(sortScale(clean));
    if (same) return { ok: true } as const;
    await tx.delete(gradeBands); // replace the whole scale
    await tx.insert(gradeBands).values(clean);
    await recordAudit(
      { action: "grading.updated", entityType: "grade_scale", entityId: null, actorUserId: access.user.id, metadata: { before, after: sortScale(clean) } },
      tx,
    );
    return { ok: true } as const;
  });
}
