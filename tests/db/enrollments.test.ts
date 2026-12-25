import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { academicYears, auditLogs, branches, classSections, students, studentEnrollments, terms } from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { createAcademicYear, createClassSection, createTerm } from "@/src/modules/academics/commands";
import {
  changeClass,
  endEnrollment,
  enrollStudents,
  getClassDetail,
  getStudentEnrollments,
  listEnrollableStudents,
  listPlacementOptions,
} from "@/src/modules/academics/enrollments";
import { changeStudentStatus } from "@/src/modules/students/commands";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const as: Record<"mca" | "amA" | "amB" | "baA", Access> = {} as never;
const ids = { years: [] as string[], branches: [] as string[], students: [] as string[] };
const br = { A: "", B: "" };
// Far-future years so tests never overlap real calendar data in a shared database.
const base = 2200 + Math.floor(Math.random() * 700);
const d = (offset: number, md: string) => `${base + offset}-${md}`;

type U = { id: string; username: string; fullName: string; isMainCenter: boolean };
const accessOf = (u: U) => loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });

/** A year (Sep–Jun) with two terms. */
async function yearWithTerms(offset: number) {
  const y = await createAcademicYear(as.mca, { name: `ZZT ${uid()}`, startsOn: d(offset, "09-01"), endsOn: d(offset + 1, "06-30") });
  if (!y.ok) throw new Error(JSON.stringify(y));
  ids.years.push(y.yearId);
  const t1 = await createTerm(as.mca, y.yearId, { name: "Term 1", startsOn: d(offset, "09-01"), endsOn: d(offset, "12-20") });
  const t2 = await createTerm(as.mca, y.yearId, { name: "Term 2", startsOn: d(offset + 1, "01-05"), endsOn: d(offset + 1, "06-30") });
  if (!t1.ok || !t2.ok) throw new Error("terms");
  return { yearId: y.yearId, t1: t1.termId, t2: t2.termId };
}
async function addClass(branchId: string, academicYearId: string, capacity = "") {
  const actor = branchId === br.A ? as.amA : as.amB;
  const r = await createClassSection(actor, { branchId, academicYearId, name: `Class ${uid()}`, programId: "", capacity });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.classId;
}
async function student(branchId: string, status: "ACTIVE" | "INACTIVE" = "ACTIVE") {
  const [s] = await db
    .insert(students)
    .values({ studentNumber: `ZZT-${uid()}`, branchId, firstName: "Zz", lastName: `T${uid()}`, status })
    .returning();
  ids.students.push(s!.id);
  return s!.id;
}
const activeOf = async (studentId: string) =>
  db.select().from(studentEnrollments).where(and(eq(studentEnrollments.studentId, studentId), eq(studentEnrollments.status, "ACTIVE")));

beforeAll(async () => {
  const rows = await db
    .insert(branches)
    .values([
      { code: `ZZT-EA${uid()}`, name: "Enr A", status: "ACTIVE" },
      { code: `ZZT-EB${uid()}`, name: "Enr B", status: "ACTIVE" },
    ])
    .returning();
  Object.assign(br, { A: rows[0]!.id, B: rows[1]!.id });
  ids.branches.push(br.A, br.B);
  const mca = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(mca.id, "MAIN_CENTER_ADMIN");
  const amA = await fx.createUser();
  await fx.grantRole(amA.id, "ACADEMIC_MANAGER");
  await fx.assignBranch(amA.id, br.A);
  const amB = await fx.createUser();
  await fx.grantRole(amB.id, "ACADEMIC_MANAGER");
  await fx.assignBranch(amB.id, br.B);
  const baA = await fx.createUser();
  await fx.grantRole(baA.id, "BRANCH_ADMIN");
  await fx.assignBranch(baA.id, br.A);
  for (const [k, u] of Object.entries({ mca, amA, amB, baA })) as[k as keyof typeof as] = await accessOf(u);
});

afterAll(async () => {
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

describe("enrolling", () => {
  it("the branch's Academic Manager enrolls active students of the branch; others cannot", async () => {
    const y = await yearWithTerms(0);
    const c = await addClass(br.A, y.yearId);
    const s1 = await student(br.A);
    const s2 = await student(br.A);
    const sB = await student(br.B);
    const off = await student(br.A, "INACTIVE");

    expect((await enrollStudents(as.baA, { classId: c, termId: y.t1, studentIds: [s1] })).ok).toBe(false);
    expect(await enrollStudents(as.amB, { classId: c, termId: y.t1, studentIds: [s1] })).toMatchObject({ ok: false, error: expect.stringContaining("does not exist") });

    const r = await enrollStudents(as.amA, { classId: c, termId: y.t1, studentIds: [s1, s2, sB, off] });
    expect(r).toMatchObject({ ok: true, enrolled: 2 });
    if (!r.ok) return;
    expect(r.skipped.map((s) => s.reason).sort()).toEqual(["not a student of this branch", "student is inactive"]);
    // No start date and a term in the future: starts on the first day of the term.
    expect((await activeOf(s1))[0]!.startsOn).toBe(d(0, "09-01"));

    const again = await enrollStudents(as.amA, { classId: c, termId: y.t1, studentIds: [s1] });
    expect(!again.ok && again.error).toContain("already in");

    const audits = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, s1), eq(auditLogs.action, "enrollment.created")));
    expect(audits).toHaveLength(1);
  });

  it("checks the term belongs to the class's year and the start date lies in the term", async () => {
    const y = await yearWithTerms(4);
    const other = await yearWithTerms(6);
    const c = await addClass(br.A, y.yearId);
    const s = await student(br.A);
    const wrongTerm = await enrollStudents(as.amA, { classId: c, termId: other.t1, studentIds: [s] });
    expect(!wrongTerm.ok && wrongTerm.fieldErrors?.termId).toBeTruthy();
    const outside = await enrollStudents(as.amA, { classId: c, termId: y.t1, studentIds: [s], startsOn: d(5, "02-01") });
    expect(!outside.ok && outside.fieldErrors?.startsOn?.[0]).toContain("within Term 1");
    expect((await enrollStudents(as.amA, { classId: c, termId: y.t1, studentIds: [s], startsOn: d(4, "10-15") })).ok).toBe(true);
    expect((await activeOf(s))[0]!.startsOn).toBe(d(4, "10-15"));
  });

  it("enforces capacity for the whole batch", async () => {
    const y = await yearWithTerms(8);
    const c = await addClass(br.A, y.yearId, "2");
    const [a, b, e] = [await student(br.A), await student(br.A), await student(br.A)];
    const tooMany = await enrollStudents(as.amA, { classId: c, termId: y.t1, studentIds: [a, b, e] });
    expect(!tooMany.ok && tooMany.error).toContain("only 2 places left");
    expect((await enrollStudents(as.amA, { classId: c, termId: y.t1, studentIds: [a, b] })).ok).toBe(true);
    const full = await enrollStudents(as.amA, { classId: c, termId: y.t1, studentIds: [e] });
    expect(!full.ok && full.error).toContain("is full");

    const detail = await getClassDetail(as.baA, c);
    expect(detail?.roster).toHaveLength(2);
    expect(detail?.canManage).toBe(false); // Branch Admin views only
    expect((await getClassDetail(as.amA, c))?.canManage).toBe(true);
    expect(await getClassDetail(as.amB, c)).toBeNull();
    const enrollable = await listEnrollableStudents(br.A);
    expect(enrollable.some((s) => s.id === e)).toBe(true);
    expect(enrollable.some((s) => s.id === a)).toBe(false);
  });

  it("refuses classes of a closed year", async () => {
    const y = await yearWithTerms(10);
    const c = await addClass(br.A, y.yearId);
    await db.update(academicYears).set({ status: "CLOSED" }).where(eq(academicYears.id, y.yearId));
    const r = await enrollStudents(as.amA, { classId: c, termId: y.t1, studentIds: [await student(br.A)] });
    expect(!r.ok && r.error).toContain("closed year");
    expect((await listPlacementOptions(br.A)).some((o) => o.classId === c)).toBe(false);
  });
});

describe("changing class and ending", () => {
  it("moving closes the old enrollment and opens a new one in the same term", async () => {
    const y = await yearWithTerms(12);
    const other = await yearWithTerms(14);
    const c1 = await addClass(br.A, y.yearId);
    const c2 = await addClass(br.A, y.yearId, "1");
    const cOtherYear = await addClass(br.A, other.yearId);
    const s = await student(br.A);
    expect((await enrollStudents(as.amA, { classId: c1, termId: y.t1, studentIds: [s], startsOn: d(12, "09-01") })).ok).toBe(true);
    const [e] = await activeOf(s);

    const sameYear = await changeClass(as.amA, e!.id, { classId: cOtherYear, onDate: d(12, "10-01") });
    expect(!sameYear.ok && sameYear.fieldErrors?.classId?.[0]).toContain("same academic year");
    const tooEarly = await changeClass(as.amA, e!.id, { classId: c2, onDate: d(12, "08-01") });
    expect(!tooEarly.ok && tooEarly.fieldErrors?.onDate).toBeTruthy();
    expect((await changeClass(as.baA, e!.id, { classId: c2, onDate: d(12, "10-01") })).ok).toBe(false);

    const moved = await changeClass(as.amA, e!.id, { classId: c2, onDate: d(12, "10-01") });
    expect(moved.ok).toBe(true);
    const history = await getStudentEnrollments(s);
    expect(history.map((h) => [h.status, h.classId])).toEqual([
      ["ACTIVE", c2],
      ["COMPLETED", c1],
    ]);
    expect(history[1]).toMatchObject({ endsOn: d(12, "10-01"), endReason: expect.stringContaining("Moved to") });
    expect(history[0]!.startsOn).toBe(d(12, "10-01"));

    // c2 (capacity 1) is now full.
    const s2 = await student(br.A);
    await enrollStudents(as.amA, { classId: c1, termId: y.t1, studentIds: [s2], startsOn: d(12, "09-01") });
    const [e2] = await activeOf(s2);
    const full = await changeClass(as.amA, e2!.id, { classId: c2, onDate: d(12, "10-02") });
    expect(!full.ok && full.fieldErrors?.classId?.[0]).toContain("full");
  });

  it("completes or cancels an enrollment, and the student can be enrolled again", async () => {
    const y = await yearWithTerms(16);
    const c = await addClass(br.A, y.yearId);
    const s = await student(br.A);
    await enrollStudents(as.amA, { classId: c, termId: y.t1, studentIds: [s], startsOn: d(16, "09-01") });
    const [e] = await activeOf(s);
    const noReason = await endEnrollment(as.amA, e!.id, "cancel", {});
    expect(!noReason.ok && noReason.fieldErrors?.reason).toBeTruthy();
    expect((await endEnrollment(as.amA, e!.id, "complete", { endsOn: d(16, "12-20") })).ok).toBe(true);
    const again = await endEnrollment(as.amA, e!.id, "complete", {});
    expect(!again.ok && again.error).toContain("already completed");

    await enrollStudents(as.amA, { classId: c, termId: y.t2, studentIds: [s], startsOn: d(17, "01-05") });
    const [e2] = await activeOf(s);
    expect((await endEnrollment(as.amA, e2!.id, "cancel", { reason: "Wrong class" })).ok).toBe(true);
    const [row] = await db.select().from(studentEnrollments).where(eq(studentEnrollments.id, e2!.id));
    expect(row).toMatchObject({ status: "CANCELLED", endReason: "Wrong class", endedBy: as.amA.user.id });
  });

  it("a student who stops being active leaves their class", async () => {
    const y = await yearWithTerms(18);
    const c = await addClass(br.A, y.yearId);
    const s = await student(br.A);
    await enrollStudents(as.amA, { classId: c, termId: y.t1, studentIds: [s] });
    expect(await activeOf(s)).toHaveLength(1);
    expect((await changeStudentStatus(as.baA, s, "WITHDRAWN", "Family moved")).ok).toBe(true);
    expect(await activeOf(s)).toHaveLength(0);
    const [row] = await getStudentEnrollments(s);
    // The placement had not started yet (future term), so it is cancelled rather than completed.
    expect(row).toMatchObject({ status: "CANCELLED", endsOn: d(18, "09-01"), endReason: "Student withdrawn" });
  });
});
