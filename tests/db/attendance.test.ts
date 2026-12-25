import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  attendanceRecords,
  attendanceSessions,
  auditLogs,
  branches,
  classSections,
  students,
  studentEnrollments,
  terms,
} from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { createAcademicYear, createClassSection, createTerm } from "@/src/modules/academics/commands";
import { enrollStudents } from "@/src/modules/academics/enrollments";
import { attendanceReport, getRegister, listDay, saveRegister, studentAttendance, type Mark } from "@/src/modules/attendance/registers";
import { attendanceScope } from "@/src/modules/attendance/rules";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const as: Record<"mca" | "amA" | "teachA" | "teachB" | "baA", Access> = {} as never;
const ids = { years: [] as string[], branches: [] as string[], students: [] as string[] };
const br = { A: "", B: "" };
// Past years (registers can't be taken for future days), spread so parallel runs rarely meet.
const base = 1500 + Math.floor(Math.random() * 400);
const d = (offset: number, md: string) => `${base + offset}-${md}`;

type U = { id: string; username: string; fullName: string; isMainCenter: boolean };
const accessOf = (u: U) => loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });

let next = 0;
/** A year (Sep–Jun) with one autumn term, a class in branch A and `n` enrolled students. */
async function setup(n: number) {
  const off = (next += 2);
  const y = await createAcademicYear(as.mca, { name: `ZZT ${uid()}`, startsOn: d(off, "09-01"), endsOn: d(off + 1, "06-30") });
  if (!y.ok) throw new Error(JSON.stringify(y));
  ids.years.push(y.yearId);
  const t = await createTerm(as.mca, y.yearId, { name: "Term 1", startsOn: d(off, "09-01"), endsOn: d(off, "12-20") });
  if (!t.ok) throw new Error(JSON.stringify(t));
  const c = await createClassSection(as.amA, { branchId: br.A, academicYearId: y.yearId, name: `Class ${uid()}`, programId: "", capacity: "" });
  if (!c.ok) throw new Error(JSON.stringify(c));
  const kids: string[] = [];
  for (let i = 0; i < n; i++) {
    const [s] = await db
      .insert(students)
      .values({ studentNumber: `ZZT-${uid()}`, branchId: br.A, fullName: `Zz Att${i} ${uid()}`, status: "ACTIVE" })
      .returning();
    ids.students.push(s!.id);
    kids.push(s!.id);
  }
  const e = await enrollStudents(as.amA, { classId: c.classId, termId: t.termId, studentIds: kids, startsOn: d(off, "09-01") });
  if (!e.ok) throw new Error(JSON.stringify(e));
  return { yearId: y.yearId, classId: c.classId, students: kids, day: (md: string) => d(off, md), off };
}
const marks = (pairs: [string, string, string?][]): Mark[] => pairs.map(([studentId, status, note]) => ({ studentId, status, note }));

beforeAll(async () => {
  const rows = await db
    .insert(branches)
    .values([
      { code: `ZZT-AA${uid()}`, name: "Att A", status: "ACTIVE" },
      { code: `ZZT-AB${uid()}`, name: "Att B", status: "ACTIVE" },
    ])
    .returning();
  Object.assign(br, { A: rows[0]!.id, B: rows[1]!.id });
  ids.branches.push(br.A, br.B);
  const mca = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(mca.id, "MAIN_CENTER_ADMIN");
  const amA = await fx.createUser();
  await fx.grantRole(amA.id, "ACADEMIC_MANAGER");
  await fx.assignBranch(amA.id, br.A);
  const teachA = await fx.createUser();
  await fx.grantRole(teachA.id, "TEACHER");
  await fx.assignBranch(teachA.id, br.A);
  const teachB = await fx.createUser();
  await fx.grantRole(teachB.id, "TEACHER");
  await fx.assignBranch(teachB.id, br.B);
  const baA = await fx.createUser();
  await fx.grantRole(baA.id, "BRANCH_ADMIN");
  await fx.assignBranch(baA.id, br.A);
  for (const [k, u] of Object.entries({ mca, amA, teachA, teachB, baA })) as[k as keyof typeof as] = await accessOf(u);
});

afterAll(async () => {
  const sessionIds = (await db.select({ id: attendanceSessions.id }).from(attendanceSessions).where(inArray(attendanceSessions.branchId, ids.branches))).map((s) => s.id);
  if (sessionIds.length) {
    await db.delete(attendanceRecords).where(inArray(attendanceRecords.sessionId, sessionIds));
    await db.delete(attendanceSessions).where(inArray(attendanceSessions.id, sessionIds));
  }
  if (ids.students.length) {
    await db.delete(studentEnrollments).where(inArray(studentEnrollments.studentId, ids.students));
    await db.delete(auditLogs).where(or(inArray(auditLogs.entityId, ids.students), inArray(auditLogs.branchId, ids.branches)));
    await db.delete(students).where(inArray(students.id, ids.students));
  }
  const termIds = ids.years.length ? (await db.select({ id: terms.id }).from(terms).where(inArray(terms.academicYearId, ids.years))).map((t) => t.id) : [];
  const classIds = (await db.select({ id: classSections.id }).from(classSections).where(inArray(classSections.branchId, ids.branches))).map((c) => c.id);
  const all = [...ids.years, ...termIds, ...classIds];
  if (all.length) await db.delete(auditLogs).where(inArray(auditLogs.entityId, all));
  await db.delete(classSections).where(inArray(classSections.branchId, ids.branches));
  if (ids.years.length) {
    await db.delete(terms).where(inArray(terms.academicYearId, ids.years));
    await db.delete(academicYears).where(inArray(academicYears.id, ids.years));
  }
  await fx.cleanup();
  await db.delete(branches).where(inArray(branches.id, ids.branches));
});

describe("taking a register", () => {
  it("lists the class roster, saves a draft, then submits once everyone is marked", async () => {
    const x = await setup(3);
    const [s1, s2, s3] = x.students as [string, string, string];
    const day = x.day("10-02");

    const reg = await getRegister(as.teachA, x.classId, day);
    expect(reg).toMatchObject({ problem: null, session: null, canRecord: true, canCorrect: false });
    expect(reg!.rows.map((r) => r.studentId).sort()).toEqual([...x.students].sort());

    const draft = await saveRegister(as.teachA, x.classId, day, marks([[s1, "PRESENT"], [s2, "ABSENT", "Sick"]]), { mode: "draft" });
    expect(draft).toMatchObject({ ok: true, status: "DRAFT", changed: 2 });

    const short = await saveRegister(as.teachA, x.classId, day, [], { mode: "submit" });
    expect(short).toMatchObject({ ok: false, missing: [s3] });

    const sub = await saveRegister(as.teachA, x.classId, day, marks([[s1, "PRESENT"], [s2, "ABSENT", "Sick"], [s3, "LATE"]]), { mode: "submit" });
    expect(sub).toMatchObject({ ok: true, status: "SUBMITTED", changed: 1 }); // only s3 was new

    const after = await getRegister(as.teachA, x.classId, day);
    expect(after!.session?.status).toBe("SUBMITTED");
    expect(after!.counts).toEqual({ PRESENT: 1, ABSENT: 1, LATE: 1, EXCUSED: 0 });
    expect(after!.rows.find((r) => r.studentId === s2)?.note).toBe("Sick");

    const again = await saveRegister(as.teachA, x.classId, day, marks([[s1, "ABSENT"]]), { mode: "draft" });
    expect(!again.ok && again.error).toContain("already submitted");

    const audits = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, after!.session!.id)));
    expect(audits.map((a) => a.action).sort()).toEqual(["attendance.saved", "attendance.submitted"]);
    const submitted = audits.find((a) => a.action === "attendance.submitted")!;
    expect(submitted.metadata).toMatchObject({ classId: x.classId, day, changed: 1, counts: { PRESENT: 1, ABSENT: 1, LATE: 1, EXCUSED: 0 } });
    expect(JSON.stringify(submitted.metadata)).not.toContain("Sick"); // notes stay out of the audit log
  });

  it("only staff of the class's branch with attendance.record may take it", async () => {
    const x = await setup(1);
    const day = x.day("10-03");
    const m = marks([[x.students[0]!, "PRESENT"]]);
    expect(await getRegister(as.teachB, x.classId, day)).toBeNull();
    expect(await saveRegister(as.teachB, x.classId, day, m, { mode: "submit" })).toMatchObject({ ok: false, error: expect.stringContaining("does not exist") });
    // Branch Admin can see the register (reports) but not take it.
    const seen = await getRegister(as.baA, x.classId, day);
    expect(seen).toMatchObject({ canRecord: false });
    expect(await saveRegister(as.baA, x.classId, day, m, { mode: "submit" })).toMatchObject({ ok: false, error: expect.stringContaining("cannot take attendance") });
  });

  it("refuses future days, days outside a term, closed years and strangers to the class", async () => {
    const x = await setup(1);
    const m = marks([[x.students[0]!, "PRESENT"]]);
    expect(await saveRegister(as.amA, x.classId, "2999-01-01", m, { mode: "draft" })).toMatchObject({ ok: false, error: expect.stringContaining("future") });
    expect(await saveRegister(as.amA, x.classId, x.day("12-28"), m, { mode: "draft" })).toMatchObject({ ok: false, error: expect.stringContaining("not inside any term") });
    expect((await getRegister(as.amA, x.classId, x.day("12-28")))!.problem).toContain("not inside any term");

    const stranger = await setup(1); // a student of another class
    const bad = await saveRegister(as.amA, x.classId, x.day("10-05"), marks([[stranger.students[0]!, "PRESENT"]]), { mode: "draft" });
    expect(!bad.ok && bad.error).toContain("class list changed");
    expect(await saveRegister(as.amA, x.classId, x.day("10-05"), marks([[x.students[0]!, "HOLIDAY"]]), { mode: "draft" })).toMatchObject({ ok: false, fieldErrors: { marks: expect.any(Array) } });

    await db.update(academicYears).set({ status: "CLOSED" }).where(eq(academicYears.id, x.yearId));
    expect(await saveRegister(as.amA, x.classId, x.day("10-06"), m, { mode: "draft" })).toMatchObject({ ok: false, error: expect.stringContaining("closed year") });
  });
});

describe("correcting a submitted register", () => {
  it("needs attendance.correct and a reason, and records what changed", async () => {
    const x = await setup(2);
    const [s1, s2] = x.students as [string, string];
    const day = x.day("11-04");
    expect((await saveRegister(as.teachA, x.classId, day, marks([[s1, "PRESENT"], [s2, "PRESENT"]]), { mode: "submit" })).ok).toBe(true);

    expect(await saveRegister(as.teachA, x.classId, day, marks([[s2, "EXCUSED"]]), { mode: "correct", reason: "Had a note" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("Only people allowed to correct"),
    });
    expect(await saveRegister(as.amA, x.classId, day, marks([[s2, "EXCUSED"]]), { mode: "correct", reason: "  " })).toMatchObject({ ok: false, fieldErrors: { reason: expect.any(Array) } });
    expect(await saveRegister(as.amA, x.classId, day, marks([[s2, "PRESENT"]]), { mode: "correct", reason: "No-op" })).toMatchObject({ ok: false, error: "Nothing was changed." });

    const fix = await saveRegister(as.amA, x.classId, day, marks([[s2, "EXCUSED"]]), { mode: "correct", reason: "Had a note" });
    expect(fix).toMatchObject({ ok: true, status: "SUBMITTED", changed: 1 });

    const reg = await getRegister(as.amA, x.classId, day);
    expect(reg!.counts).toEqual({ PRESENT: 1, ABSENT: 0, LATE: 0, EXCUSED: 1 });
    const [audit] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, reg!.session!.id), eq(auditLogs.action, "attendance.corrected")));
    expect(audit!.metadata).toMatchObject({ reason: "Had a note", changes: [{ studentId: s2, from: "PRESENT", to: "EXCUSED" }] });

    // Correcting a register that was never submitted is refused.
    const other = await saveRegister(as.amA, x.classId, x.day("11-05"), marks([[s1, "ABSENT"]]), { mode: "correct", reason: "x" });
    expect(!other.ok && other.error).toContain("not been submitted");
  });
});

describe("day overview and reports", () => {
  it("lists classes of the day with their register status, and reports submitted registers only", async () => {
    const x = await setup(2);
    const [s1, s2] = x.students as [string, string];
    const d1 = x.day("09-10");
    const d2 = x.day("09-11");
    const d3 = x.day("09-12");
    await saveRegister(as.teachA, x.classId, d1, marks([[s1, "PRESENT"], [s2, "ABSENT"]]), { mode: "submit" });
    await saveRegister(as.teachA, x.classId, d2, marks([[s1, "LATE"], [s2, "ABSENT"]]), { mode: "submit" });
    await saveRegister(as.teachA, x.classId, d3, marks([[s1, "ABSENT"]]), { mode: "draft" });

    const scopeA = attendanceScope(as.teachA);
    const day1 = await listDay(as.teachA, d1, scopeA);
    expect(day1.find((r) => r.classId === x.classId)).toMatchObject({ roster: 2, sessionStatus: "SUBMITTED", counts: { PRESENT: 1, ABSENT: 1 }, canRecord: true });
    expect((await listDay(as.teachA, d3, scopeA)).find((r) => r.classId === x.classId)?.sessionStatus).toBe("DRAFT");
    expect((await listDay(as.teachB, d1, attendanceScope(as.teachB))).some((r) => r.classId === x.classId)).toBe(false);

    const rep = await attendanceReport(scopeA, { from: d1, to: d3, classId: x.classId });
    expect(rep.registers).toBe(2); // the draft is not counted
    expect(rep.total).toEqual({ PRESENT: 1, ABSENT: 2, LATE: 1, EXCUSED: 0 });
    expect(rep.students[0]).toMatchObject({ studentId: s2, counts: { ABSENT: 2 } }); // most absences first
    expect((await attendanceReport(attendanceScope(as.teachB), { from: d1, to: d3, classId: x.classId })).registers).toBe(0);

    const mine = await studentAttendance(s2);
    expect(mine.years).toEqual([{ yearId: x.yearId, yearName: expect.any(String), counts: { PRESENT: 0, ABSENT: 2, LATE: 0, EXCUSED: 0 } }]);
    expect(mine.recent.map((r) => r.day)).toEqual([d2, d1]);
  });
});
