import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  auditLogs,
  branches,
  classSections,
  courses,
  examMarks,
  examPapers,
  exams,
  students,
  studentEnrollments,
  terms,
} from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { createAcademicYear, createClassSection, createCourse, createTerm, setClassCourses } from "@/src/modules/academics/commands";
import { enrollStudents } from "@/src/modules/academics/enrollments";
import {
  addPapers,
  createExam,
  deleteExam,
  listGradeScale,
  openMarking,
  publishExam,
  removePaper,
  reopenExam,
  returnPaper,
  setGradeScale,
  updatePaper,
} from "@/src/modules/exams/exams";
import { getPaperSheet, saveMarks, type MarkEntry } from "@/src/modules/exams/marks";
import { classResults, getExam, listExams, studentResults } from "@/src/modules/exams/queries";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const as: Record<"mca" | "amA" | "eoA" | "teachA" | "teachB" | "baA", Access> = {} as never;
const ids = { years: [] as string[], branches: [] as string[], students: [] as string[], courses: [] as string[] };
const br = { A: "", B: "" };
// A distant past so these calendars never meet other tests' or real years.
const base = 1000 + Math.floor(Math.random() * 400);
const d = (offset: number, md: string) => `${base + offset}-${md}`;

type U = { id: string; username: string; fullName: string; isMainCenter: boolean };
const accessOf = (u: U) => loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });

let next = 0;
/** A year with one term, a class in branch A teaching two courses, and `n` enrolled students. */
async function setup(n: number) {
  const off = (next += 2);
  const y = await createAcademicYear(as.mca, { name: `ZZT ${uid()}`, startsOn: d(off, "09-01"), endsOn: d(off + 1, "06-30") });
  if (!y.ok) throw new Error(JSON.stringify(y));
  ids.years.push(y.yearId);
  const t = await createTerm(as.mca, y.yearId, { name: "Term 1", startsOn: d(off, "09-01"), endsOn: d(off, "12-20") });
  if (!t.ok) throw new Error(JSON.stringify(t));
  const c = await createClassSection(as.amA, { branchId: br.A, academicYearId: y.yearId, name: `Class ${uid()}`, capacity: "" });
  if (!c.ok) throw new Error(JSON.stringify(c));
  const course = async (name: string) => {
    const r = await createCourse(as.mca, { code: `ZZT-${uid().toUpperCase()}`, name, description: "" });
    if (!r.ok) throw new Error(JSON.stringify(r));
    ids.courses.push(r.courseId);
    return r.courseId;
  };
  const math = await course("Maths");
  const eng = await course("English");
  const art = await course("Art"); // not taught in the class
  const set = await setClassCourses(as.amA, c.classId, [math, eng]);
  if (!set.ok) throw new Error(JSON.stringify(set));
  const kids: string[] = [];
  for (let i = 0; i < n; i++) {
    const [s] = await db
      .insert(students)
      .values({ studentNumber: `ZZT-${uid()}`, branchId: br.A, fullName: `Zz Exam${i} ${uid()}`, status: "ACTIVE" })
      .returning();
    ids.students.push(s!.id);
    kids.push(s!.id);
  }
  const e = await enrollStudents(as.amA, { classId: c.classId, termId: t.termId, studentIds: kids, startsOn: d(off, "09-01") });
  if (!e.ok) throw new Error(JSON.stringify(e));
  return { yearId: y.yearId, termId: t.termId, classId: c.classId, math, eng, art, students: kids, day: (md: string) => d(off, md) };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function examWithPapers(x: Setup, max = "50") {
  const e = await createExam(as.eoA, { branchId: br.A, termId: x.termId, name: `Midterm ${uid()}`, weight: "40", startsOn: "", endsOn: "" });
  if (!e.ok) throw new Error(JSON.stringify(e));
  const p = await addPapers(as.eoA, e.examId, { classId: x.classId, courseIds: [x.math, x.eng], maxMarks: max, sitsOn: "" });
  if (!p.ok) throw new Error(JSON.stringify(p));
  const detail = await getExam(as.eoA, e.examId);
  const paper = (course: string) => detail!.papers.find((pp) => pp.courseName === course)!.id;
  return { examId: e.examId, mathPaper: paper("Maths"), engPaper: paper("English") };
}
const entry = (studentId: string, value: string, absent = false): MarkEntry => ({ studentId, value, absent });

beforeAll(async () => {
  const rows = await db
    .insert(branches)
    .values([
      { code: `ZZT-XA${uid()}`, name: "Exam A", status: "ACTIVE" },
      { code: `ZZT-XB${uid()}`, name: "Exam B", status: "ACTIVE" },
    ])
    .returning();
  Object.assign(br, { A: rows[0]!.id, B: rows[1]!.id });
  ids.branches.push(br.A, br.B);
  const mca = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(mca.id, "MAIN_CENTER_ADMIN");
  const users: Record<string, U> = { mca };
  for (const [key, role, branch] of [
    ["amA", "ACADEMIC_MANAGER", br.A],
    ["eoA", "EXAM_OFFICER", br.A],
    ["teachA", "TEACHER", br.A],
    ["teachB", "TEACHER", br.B],
    ["baA", "BRANCH_ADMIN", br.A],
  ] as const) {
    const u = await fx.createUser();
    await fx.grantRole(u.id, role);
    await fx.assignBranch(u.id, branch);
    users[key] = u;
  }
  for (const [k, u] of Object.entries(users)) as[k as keyof typeof as] = await accessOf(u);
});

afterAll(async () => {
  const examIds = (await db.select({ id: exams.id }).from(exams).where(inArray(exams.branchId, ids.branches))).map((e) => e.id);
  if (examIds.length) {
    const paperIds = (await db.select({ id: examPapers.id }).from(examPapers).where(inArray(examPapers.examId, examIds))).map((p) => p.id);
    if (paperIds.length) await db.delete(examMarks).where(inArray(examMarks.paperId, paperIds));
    await db.delete(exams).where(inArray(exams.id, examIds));
  }
  if (ids.students.length) {
    await db.delete(studentEnrollments).where(inArray(studentEnrollments.studentId, ids.students));
    await db.delete(auditLogs).where(or(inArray(auditLogs.entityId, ids.students), inArray(auditLogs.branchId, ids.branches)));
    await db.delete(students).where(inArray(students.id, ids.students));
  }
  const termIds = ids.years.length ? (await db.select({ id: terms.id }).from(terms).where(inArray(terms.academicYearId, ids.years))).map((t) => t.id) : [];
  const classIds = (await db.select({ id: classSections.id }).from(classSections).where(inArray(classSections.branchId, ids.branches))).map((c) => c.id);
  const all = [...ids.years, ...termIds, ...classIds, ...ids.courses];
  if (all.length) await db.delete(auditLogs).where(inArray(auditLogs.entityId, all));
  await db.delete(classSections).where(inArray(classSections.branchId, ids.branches)); // class courses go with them
  if (ids.courses.length) await db.delete(courses).where(inArray(courses.id, ids.courses));
  if (ids.years.length) {
    await db.delete(terms).where(inArray(terms.academicYearId, ids.years));
    await db.delete(academicYears).where(inArray(academicYears.id, ids.years));
  }
  await fx.cleanup();
  await db.delete(branches).where(inArray(branches.id, ids.branches));
});

describe("setting up an exam", () => {
  it("the branch's exam officer creates exams and papers for the class's courses", async () => {
    const x = await setup(1);
    const input = { branchId: br.A, termId: x.termId, name: `Final ${uid()}`, weight: "60", startsOn: x.day("12-01"), endsOn: x.day("12-10") };
    expect((await createExam(as.teachA, input)).ok).toBe(false);
    expect((await createExam(as.baA, input)).ok).toBe(false);
    expect((await createExam(as.eoA, { ...input, branchId: br.B })).ok).toBe(false); // not their branch
    expect(await createExam(as.eoA, { ...input, endsOn: x.day("12-25") })).toMatchObject({ ok: false, fieldErrors: { startsOn: [expect.stringContaining("within Term 1")] } });
    expect(await createExam(as.eoA, { ...input, weight: "150" })).toMatchObject({ ok: false, fieldErrors: { weight: expect.any(Array) } });
    const e = await createExam(as.eoA, input);
    expect(e.ok).toBe(true);
    if (!e.ok) return;
    expect(await createExam(as.eoA, input)).toMatchObject({ ok: false, fieldErrors: { name: [expect.stringContaining("already has an exam")] } });

    expect(await addPapers(as.eoA, e.examId, { classId: x.classId, courseIds: [x.art], maxMarks: "100", sitsOn: "" })).toMatchObject({ ok: false, fieldErrors: { courseId: expect.any(Array) } });
    expect(await addPapers(as.eoA, e.examId, { classId: x.classId, courseIds: [x.math], maxMarks: "0", sitsOn: "" })).toMatchObject({ ok: false, fieldErrors: { maxMarks: expect.any(Array) } });
    expect(await addPapers(as.teachA, e.examId, { classId: x.classId, courseIds: [x.math], maxMarks: "100", sitsOn: "" })).toMatchObject({ ok: false });
    expect(await addPapers(as.eoA, e.examId, { classId: x.classId, courseIds: [x.math], maxMarks: "100", sitsOn: x.day("12-02") })).toMatchObject({ ok: true, added: 1 });
    expect(await addPapers(as.eoA, e.examId, { classId: x.classId, courseIds: [x.math, x.eng], maxMarks: "100", sitsOn: "" })).toMatchObject({ ok: true, added: 1, skipped: 1 });

    const detail = await getExam(as.eoA, e.examId);
    expect(detail).toMatchObject({ status: "SETUP", canManage: true, canPublish: true, seesUnpublished: true });
    expect(detail!.papers).toHaveLength(2);
    expect(await getExam(as.teachB, e.examId)).toBeNull(); // other branch
    expect((await listExams(as.teachB)).some((r) => r.id === e.examId)).toBe(false);

    const eng = detail!.papers.find((p) => p.courseName === "English")!;
    expect((await updatePaper(as.eoA, eng.id, { maxMarks: "80", sitsOn: "" })).ok).toBe(true);
    expect((await removePaper(as.eoA, eng.id)).ok).toBe(true);
    expect((await deleteExam(as.eoA, e.examId)).ok).toBe(true);
    expect(await getExam(as.eoA, e.examId)).toBeNull();
  });
});

describe("entering marks", () => {
  it("validates marks, needs everyone for submission, and locks a submitted paper", async () => {
    const x = await setup(3);
    const [s1, s2, s3] = x.students as [string, string, string];
    const { examId, mathPaper } = await examWithPapers(x);

    expect(await saveMarks(as.teachA, mathPaper, [entry(s1, "40")], "draft")).toMatchObject({ ok: false, error: expect.stringContaining("not been opened") });
    expect((await openMarking(as.teachA, examId)).ok).toBe(false);
    expect((await openMarking(as.eoA, examId)).ok).toBe(true);

    const sheet = await getPaperSheet(as.teachA, mathPaper);
    expect(sheet).toMatchObject({ canEnter: true, maxMarks: 50, problem: null });
    expect(sheet!.rows.map((r) => r.studentId).sort()).toEqual([...x.students].sort());

    expect(await saveMarks(as.teachB, mathPaper, [entry(s1, "40")], "draft")).toMatchObject({ ok: false, error: expect.stringContaining("does not exist") });
    expect(await saveMarks(as.baA, mathPaper, [entry(s1, "40")], "draft")).toMatchObject({ ok: false, error: expect.stringContaining("cannot enter marks") });

    const bad = await saveMarks(as.teachA, mathPaper, [entry(s1, "45"), entry(s2, "60"), entry(s3, "abc")], "draft");
    expect(bad).toMatchObject({ ok: false, rowErrors: { [s2]: "At most 50.", [s3]: expect.any(String) } });
    expect(await db.select().from(examMarks).where(eq(examMarks.paperId, mathPaper))).toHaveLength(0); // nothing saved

    expect(await saveMarks(as.teachA, mathPaper, [entry(s1, "45"), entry(s2, "", true), entry(s3, "")], "draft")).toMatchObject({ ok: true, status: "DRAFT", changed: 2 });
    expect(await saveMarks(as.teachA, mathPaper, [], "submit")).toMatchObject({ ok: false, missing: [s3] });
    expect(await saveMarks(as.teachA, mathPaper, [entry(s3, "30.5")], "submit")).toMatchObject({ ok: true, status: "SUBMITTED", changed: 1 });
    expect(await saveMarks(as.teachA, mathPaper, [entry(s1, "10")], "draft")).toMatchObject({ ok: false, error: expect.stringContaining("submitted") });

    const marks = await db.select().from(examMarks).where(eq(examMarks.paperId, mathPaper));
    expect(Object.fromEntries(marks.map((m) => [m.studentId, m.absent ? "ABS" : m.marks]))).toEqual({ [s1]: 45, [s2]: "ABS", [s3]: 30.5 });

    // Returning the paper needs exams.manage and a reason; then marks can change again.
    expect((await returnPaper(as.teachA, mathPaper, "typo")).ok).toBe(false);
    expect(await returnPaper(as.eoA, mathPaper, " ")).toMatchObject({ ok: false, fieldErrors: { reason: expect.any(Array) } });
    expect((await returnPaper(as.eoA, mathPaper, "Wrong mark for one student")).ok).toBe(true);
    expect(await saveMarks(as.teachA, mathPaper, [entry(s1, "40")], "submit")).toMatchObject({ ok: true, changed: 1 });

    const audits = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, examId), eq(auditLogs.action, "exam.paper_submitted")));
    expect(audits).toHaveLength(2);
    const correction = audits.find((a) => (a.metadata as { changed: number }).changed === 1 && (a.metadata as { edits?: unknown }).edits);
    expect(correction?.metadata).toMatchObject({ edits: [{ studentId: s1, from: 45, to: 40 }] });
  });
});

describe("publishing results", () => {
  it("needs every paper submitted and the publish permission; published results are read-only until reopened", async () => {
    const x = await setup(3);
    const [s1, s2, s3] = x.students as [string, string, string];
    const { examId, mathPaper, engPaper } = await examWithPapers(x);
    await openMarking(as.eoA, examId);
    await saveMarks(as.teachA, mathPaper, [entry(s1, "45"), entry(s2, "25"), entry(s3, "", true)], "submit");

    // Before publication, Branch Admin (view only) sees no marks and no result sheet.
    expect((await getPaperSheet(as.baA, mathPaper))!.rows).toHaveLength(0);
    expect(await classResults(as.baA, examId, x.classId)).toBeNull();
    const provisional = await classResults(as.eoA, examId, x.classId);
    expect(provisional).toMatchObject({ provisional: true });

    expect(await publishExam(as.eoA, examId)).toMatchObject({ ok: false, error: expect.stringContaining("1 paper is not submitted") });
    await saveMarks(as.teachA, engPaper, [entry(s1, "50"), entry(s2, "25"), entry(s3, "20")], "submit");
    expect(await publishExam(as.teachA, examId)).toMatchObject({ ok: false, error: expect.stringContaining("Only people allowed to publish") });
    expect(await publishExam(as.baA, examId)).toMatchObject({ ok: false });
    expect((await publishExam(as.eoA, examId)).ok).toBe(true);

    const [published] = await db.select().from(exams).where(eq(exams.id, examId));
    expect(published).toMatchObject({ status: "PUBLISHED", gradeScale: await listGradeScale() });
    expect(await saveMarks(as.teachA, engPaper, [entry(s1, "10")], "draft")).toMatchObject({ ok: false, error: expect.stringContaining("published") });
    expect((await returnPaper(as.eoA, engPaper, "x")).ok).toBe(false);

    // Results: absent counts as 0; ranks by average.
    const r = await classResults(as.baA, examId, x.classId);
    expect(r).toMatchObject({ provisional: false });
    const row = (id: string) => r!.students.find((s) => s.studentId === id)!;
    expect(row(s1)).toMatchObject({ total: 95, totalMax: 100, percent: 95, rank: 1 });
    expect(row(s2)).toMatchObject({ total: 50, percent: 50, rank: 2 });
    expect(row(s3)).toMatchObject({ total: 20, percent: 20, rank: 3 });
    expect(row(s3).cells[mathPaper]).toMatchObject({ absent: true, percent: 0 });
    const scale = published!.gradeScale!;
    const top = [...scale].sort((a, b) => b.minPercent - a.minPercent).find((b) => 95 >= b.minPercent)!;
    expect(row(s1).grade?.grade).toBe(top.grade);

    // The student's transcript shows the published exam with its weight.
    const transcript = await studentResults(as.baA, s1, br.A);
    const term = transcript!.find((t) => t.termId === x.termId)!;
    expect(term.exams).toHaveLength(1);
    expect(term.exams[0]).toMatchObject({ examId, weight: 40, total: 95, totalMax: 100, percent: 95 });
    expect(term.weighted).toBe(95);
    expect(await studentResults(as.teachB, s1, br.A)).toBeNull();

    // Reopening needs the publish permission and a reason.
    expect((await reopenExam(as.teachA, examId, "Mistake")).ok).toBe(false);
    expect(await reopenExam(as.eoA, examId, "")).toMatchObject({ ok: false, fieldErrors: { reason: expect.any(Array) } });
    expect((await reopenExam(as.eoA, examId, "English marks were swapped")).ok).toBe(true);
    const [reopened] = await db.select().from(exams).where(eq(exams.id, examId));
    expect(reopened).toMatchObject({ status: "MARKING", gradeScale: null, publishedAt: null });
    expect((await studentResults(as.baA, s1, br.A))!.some((t) => t.termId === x.termId)).toBe(false); // no longer published
    expect((await returnPaper(as.eoA, engPaper, "Swap the marks")).ok).toBe(true);

    const actions = (await db.select().from(auditLogs).where(eq(auditLogs.entityId, examId))).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["exam.created", "exam.papers_added", "exam.marking_opened", "exam.published", "exam.reopened", "exam.paper_returned"]));
    const [reopenAudit] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, examId), eq(auditLogs.action, "exam.reopened")));
    expect(reopenAudit!.metadata).toMatchObject({ reason: "English marks were swapped" });
  });
});

describe("grading scale", () => {
  it("only Main Center may change it, and a broken scale is refused", async () => {
    const current = await listGradeScale();
    expect(await setGradeScale(as.eoA, current)).toMatchObject({ ok: false, error: expect.stringContaining("Main Center") });
    expect(await setGradeScale(as.mca, [{ grade: "A", minPercent: 50, remark: null, isPass: true }, { grade: "B", minPercent: 10, remark: null, isPass: false }])).toMatchObject({
      ok: false,
      error: expect.stringContaining("0%"),
    });
    // Saving the same scale changes nothing.
    expect(await setGradeScale(as.mca, current)).toMatchObject({ ok: true });
    expect(await listGradeScale()).toEqual(current);
  });
});
