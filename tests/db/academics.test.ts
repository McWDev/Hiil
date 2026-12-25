import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, or } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { academicYears, auditLogs, branches, classSections, programs, students, studentEnrollments, terms } from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import type { Access } from "@/src/modules/identity/rbac/policy";
import {
  changeYearStatus,
  createAcademicYear,
  createClassSection,
  createProgram,
  createTerm,
  deleteClassSection,
  deleteTerm,
  updateAcademicYear,
  updateClassSection,
  updateProgram,
  updateTerm,
} from "@/src/modules/academics/commands";
import { listAcademicYears, listClassSections } from "@/src/modules/academics/queries";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const as: Record<"mca" | "amA" | "amB" | "baA", Access> = {} as never;
const ids = { years: [] as string[], programs: [] as string[], branches: [] as string[], classes: [] as string[], students: [] as string[] };
const br = { A: "", B: "", S: "" };
// Far-future years so tests never overlap real calendar data in a shared database.
const base = 2200 + Math.floor(Math.random() * 700);
const Y = (offset: number) => ({ startsOn: `${base + offset}-09-01`, endsOn: `${base + offset + 1}-06-30` });

type U = { id: string; username: string; fullName: string; isMainCenter: boolean };
const accessOf = (u: U) => loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });

async function year(offset: number) {
  const r = await createAcademicYear(as.mca, { name: `ZZT ${uid()}`, ...Y(offset) });
  if (!r.ok) throw new Error(JSON.stringify(r));
  ids.years.push(r.yearId);
  return r.yearId;
}
async function program() {
  const r = await createProgram(as.mca, { code: `ZZT-${uid().toUpperCase()}`, name: "Test program" });
  if (!r.ok) throw new Error(JSON.stringify(r));
  ids.programs.push(r.programId);
  return r.programId;
}
async function addClass(actor: Access, branchId: string, academicYearId: string, over: Partial<{ name: string; programId: string; capacity: string }> = {}) {
  const r = await createClassSection(actor, { branchId, academicYearId, name: `Class ${uid()}`, programId: "", capacity: "", ...over });
  if (r.ok) ids.classes.push(r.classId);
  return r;
}

beforeAll(async () => {
  const rows = await db
    .insert(branches)
    .values([
      { code: `ZZT-AA${uid()}`, name: "Acad A", status: "ACTIVE" },
      { code: `ZZT-AB${uid()}`, name: "Acad B", status: "ACTIVE" },
      { code: `ZZT-AS${uid()}`, name: "Acad Suspended", status: "SUSPENDED" },
    ])
    .returning();
  Object.assign(br, { A: rows[0]!.id, B: rows[1]!.id, S: rows[2]!.id });
  ids.branches.push(br.A, br.B, br.S);
  const mca = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(mca.id, "MAIN_CENTER_ADMIN");
  const amA = await fx.createUser();
  await fx.grantRole(amA.id, "ACADEMIC_MANAGER");
  await fx.assignBranch(amA.id, br.A);
  await fx.assignBranch(amA.id, br.S);
  const amB = await fx.createUser();
  await fx.grantRole(amB.id, "ACADEMIC_MANAGER");
  await fx.assignBranch(amB.id, br.B);
  const baA = await fx.createUser();
  await fx.grantRole(baA.id, "BRANCH_ADMIN");
  await fx.assignBranch(baA.id, br.A);
  for (const [k, u] of Object.entries({ mca, amA, amB, baA })) as[k as keyof typeof as] = await accessOf(u);
});

afterAll(async () => {
  const entityIds = [...ids.years, ...ids.programs, ...ids.classes];
  if (ids.students.length) {
    await db.delete(studentEnrollments).where(inArray(studentEnrollments.studentId, ids.students));
    await db.delete(students).where(inArray(students.id, ids.students));
  }
  const termIds = ids.years.length ? (await db.select({ id: terms.id }).from(terms).where(inArray(terms.academicYearId, ids.years))).map((t) => t.id) : [];
  const all = [...entityIds, ...termIds];
  if (all.length) await db.delete(auditLogs).where(or(inArray(auditLogs.entityId, all), inArray(auditLogs.branchId, ids.branches)));
  await db.delete(classSections).where(inArray(classSections.branchId, ids.branches));
  if (ids.years.length) {
    await db.delete(terms).where(inArray(terms.academicYearId, ids.years));
    await db.delete(academicYears).where(inArray(academicYears.id, ids.years));
  }
  if (ids.programs.length) await db.delete(programs).where(inArray(programs.id, ids.programs));
  await fx.cleanup();
  await db.delete(branches).where(inArray(branches.id, ids.branches));
});

describe("academic years", () => {
  it("only Main Center manages the calendar", async () => {
    expect((await createAcademicYear(as.amA, { name: `ZZT ${uid()}`, ...Y(500) })).ok).toBe(false);
    expect((await createAcademicYear(as.baA, { name: `ZZT ${uid()}`, ...Y(500) })).ok).toBe(false);
  });

  it("validates dates and refuses overlapping years", async () => {
    const bad = await createAcademicYear(as.mca, { name: `ZZT ${uid()}`, startsOn: `${base}-09-01`, endsOn: `${base}-08-01` });
    expect(!bad.ok && bad.fieldErrors?.endsOn).toBeTruthy();
    await year(10);
    const clash = await createAcademicYear(as.mca, { name: `ZZT ${uid()}`, startsOn: `${base + 11}-01-01`, endsOn: `${base + 11}-12-31` });
    expect(!clash.ok && clash.fieldErrors?.startsOn?.[0]).toContain("Overlaps");
  });

  it("planned → current → closed; one current year; closed is read-only", async () => {
    const [existing] = await db.select().from(academicYears).where(eq(academicYears.status, "ACTIVE"));
    const a = await year(20);
    const b = await year(22);
    if (existing) {
      // A real current year exists in this database: activation must be refused.
      expect(await changeYearStatus(as.mca, a, "activate")).toMatchObject({ ok: false, error: expect.stringContaining("Close it first") });
      return;
    }
    expect((await changeYearStatus(as.mca, a, "activate")).ok).toBe(true);
    expect(await changeYearStatus(as.mca, b, "activate")).toMatchObject({ ok: false, error: expect.stringContaining("Close it first") });
    expect((await changeYearStatus(as.mca, a, "close")).ok).toBe(true);
    expect((await updateAcademicYear(as.mca, a, { name: "Renamed", ...Y(20) })).ok).toBe(false);
    expect((await createTerm(as.mca, a, { name: "Late", startsOn: `${base + 20}-10-01`, endsOn: `${base + 20}-11-01` })).ok).toBe(false);
    expect((await changeYearStatus(as.mca, a, "activate")).ok).toBe(false);
  });
});

describe("terms", () => {
  it("must fall within the year and not overlap", async () => {
    const y = await year(30);
    const y0 = `${base + 30}`;
    const y1 = `${base + 31}`;
    expect((await createTerm(as.mca, y, { name: "Term 1", startsOn: `${y0}-09-01`, endsOn: `${y0}-12-15` })).ok).toBe(true);
    const overlap = await createTerm(as.mca, y, { name: "Term 2", startsOn: `${y0}-12-10`, endsOn: `${y1}-03-01` });
    expect(!overlap.ok && overlap.fieldErrors?.startsOn?.[0]).toContain("Overlaps Term 1");
    const outside = await createTerm(as.mca, y, { name: "Term 3", startsOn: `${y1}-06-01`, endsOn: `${y1}-07-15` });
    expect(!outside.ok && outside.fieldErrors?.startsOn?.[0]).toContain("must fall within");
    const dup = await createTerm(as.mca, y, { name: "Term 1", startsOn: `${y1}-01-05`, endsOn: `${y1}-03-01` });
    expect(!dup.ok && dup.fieldErrors?.name).toBeTruthy();
    const t2 = await createTerm(as.mca, y, { name: "Term 2", startsOn: `${y1}-01-05`, endsOn: `${y1}-03-30` });
    expect(t2.ok).toBe(true);
    if (!t2.ok) return;
    expect((await updateTerm(as.mca, t2.termId, { name: "Term 2", startsOn: `${y1}-01-05`, endsOn: `${y1}-04-15` })).ok).toBe(true);
    // Shrinking the year must not leave terms outside it.
    expect((await updateAcademicYear(as.mca, y, { name: "ZZT shrink", startsOn: `${y0}-09-01`, endsOn: `${y1}-02-01` })).ok).toBe(false);
    expect((await deleteTerm(as.amA, t2.termId)).ok).toBe(false);
    expect((await deleteTerm(as.mca, t2.termId)).ok).toBe(true);
    const listed = (await listAcademicYears()).find((r) => r.id === y);
    expect(listed!.terms.map((t) => t.name)).toEqual(["Term 1"]);
  });
});

describe("programs", () => {
  it("unique codes; can be switched off", async () => {
    const code = `ZZT-${uid().toUpperCase()}`;
    const r = await createProgram(as.mca, { code: code.toLowerCase(), name: "Primary" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    ids.programs.push(r.programId);
    expect((await createProgram(as.mca, { code, name: "Again" })).ok).toBe(false);
    expect((await createProgram(as.amA, { code: `ZZT-${uid().toUpperCase()}`, name: "No" })).ok).toBe(false);
    expect((await updateProgram(as.mca, r.programId, { name: "Primary school", isActive: false })).ok).toBe(true);
    const y = await year(40);
    const c = await addClass(as.amA, br.A, y, { programId: r.programId });
    expect(!c.ok && c.fieldErrors?.programId?.[0]).toContain("no longer offered");
  });
});

describe("classes", () => {
  it("the branch's Academic Manager adds classes in their active branches only", async () => {
    const y = await year(50);
    const p = await program();
    const ok = await addClass(as.amA, br.A, y, { name: "Grade 7 A", programId: p, capacity: "30" });
    expect(ok.ok).toBe(true);
    expect((await addClass(as.amA, br.A, y, { name: "Grade 7 A" })).ok).toBe(false); // duplicate name
    expect((await addClass(as.amA, br.B, y)).ok).toBe(false); // not their branch
    expect((await addClass(as.amA, br.S, y)).ok).toBe(false); // suspended branch
    expect((await addClass(as.baA, br.A, y)).ok).toBe(false); // Branch Admin only views
    expect((await addClass(as.mca, br.B, y)).ok).toBe(true); // Main Center can help any branch

    const mine = await listClassSections(as.amA, { yearId: y });
    expect(mine.every((c) => c.branchId === br.A || c.branchId === br.S)).toBe(true);
    expect(mine.find((c) => c.name === "Grade 7 A")).toMatchObject({ canManage: true, capacity: 30, programId: p });
    expect((await listClassSections(as.baA, { yearId: y })).every((c) => !c.canManage)).toBe(true);
    expect((await listClassSections(as.mca, { yearId: y })).length).toBeGreaterThanOrEqual(2);
  });

  it("capacity cannot drop below active enrollments; enrolled classes cannot be removed", async () => {
    const y = await year(60);
    const c = await addClass(as.amA, br.A, y, { capacity: "5" });
    if (!c.ok) throw new Error("setup");
    const t = await createTerm(as.mca, y, { name: "T1", startsOn: `${base + 60}-09-01`, endsOn: `${base + 60}-12-01` });
    if (!t.ok) throw new Error("setup");
    for (let i = 0; i < 2; i++) {
      const [s] = await db
        .insert(students)
        .values({ studentNumber: `ZZT-${uid()}`, branchId: br.A, firstName: "E", lastName: `${i}` })
        .returning();
      ids.students.push(s!.id);
      await db.insert(studentEnrollments).values({ studentId: s!.id, branchId: br.A, classSectionId: c.classId, termId: t.termId, startsOn: `${base + 60}-09-01` });
    }
    const shrink = await updateClassSection(as.amA, c.classId, { name: "Shrunk", programId: "", capacity: "1" });
    expect(!shrink.ok && shrink.fieldErrors?.capacity?.[0]).toContain("2 students");
    expect((await updateClassSection(as.amA, c.classId, { name: "Renamed", programId: "", capacity: "2" })).ok).toBe(true);
    expect(await deleteClassSection(as.amA, c.classId)).toMatchObject({ ok: false, error: expect.stringContaining("cannot be removed") });
    expect((await deleteTerm(as.mca, t.termId)).ok).toBe(false); // term has enrollments

    const empty = await addClass(as.amA, br.A, y);
    if (!empty.ok) throw new Error("setup");
    expect((await deleteClassSection(as.amB, empty.classId)).ok).toBe(false);
    expect((await deleteClassSection(as.amA, empty.classId)).ok).toBe(true);
  });
});
