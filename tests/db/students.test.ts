import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { auditLogs, branches, students, userBranchScopes } from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import type { Access } from "@/src/modules/identity/rbac/policy";
import {
  changeStudentStatus,
  registerStudent,
  updateStudent,
  type ProfileInput,
} from "@/src/modules/students/commands";
import { getStudentDetail, listRegistrationBranches, listStudents } from "@/src/modules/students/queries";
import { STUDENT_NUMBER_PATTERN } from "@/src/modules/students/rules";
import { getOverviewKpis } from "@/src/modules/reporting/overview";
import { transitionBranch } from "@/src/modules/branches/commands";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const branchIds: string[] = [];
const studentIds: string[] = [];
const as: Record<"mca" | "sa" | "baA" | "baB" | "teacherA", Access> = {} as never;
const br = { A: "", B: "", S: "" };
const tag = uid(); // unique surname so searches only see this run's students

const profile = (over: Partial<ProfileInput> = {}): ProfileInput => ({
  firstName: "Amina",
  middleName: "",
  lastName: `Zzt${tag}`,
  dateOfBirth: "2012-03-04",
  gender: "FEMALE",
  phone: "",
  email: "",
  address: "",
  guardianName: "Hodan Ali",
  guardianRelationship: "Mother",
  guardianPhone: "+252 61 555 0101",
  admissionDate: "",
  ...over,
});

async function register(actor: Access, branchId: string, over: Partial<ProfileInput> = {}, confirmDuplicate = false) {
  const r = await registerStudent(actor, { ...profile(over), branchId }, { confirmDuplicate });
  if (r.ok) studentIds.push(r.studentId);
  return r;
}

async function newStudent(over: Partial<ProfileInput> = {}) {
  const r = await register(as.baA, br.A, { firstName: `S${uid()}`, ...over });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
}

type U = { id: string; username: string; fullName: string; isMainCenter: boolean };
const accessOf = (u: U) => loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });

beforeAll(async () => {
  const rows = await db
    .insert(branches)
    .values([
      { code: `ZZT-SA${uid()}`, name: "Students A", status: "ACTIVE" },
      { code: `ZZT-SB${uid()}`, name: "Students B", status: "ACTIVE" },
      { code: `ZZT-SS${uid()}`, name: "Students Suspended", status: "ACTIVE" },
    ])
    .returning();
  Object.assign(br, { A: rows[0]!.id, B: rows[1]!.id, S: rows[2]!.id });
  branchIds.push(br.A, br.B, br.S);

  const mca = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(mca.id, "MAIN_CENTER_ADMIN");
  const sa = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(sa.id, "SUPER_ADMIN");
  const baA = await fx.createUser();
  await fx.grantRole(baA.id, "BRANCH_ADMIN");
  await fx.assignBranch(baA.id, br.A);
  await fx.assignBranch(baA.id, br.S);
  const baB = await fx.createUser();
  await fx.grantRole(baB.id, "BRANCH_ADMIN");
  await fx.assignBranch(baB.id, br.B);
  const teacherA = await fx.createUser();
  await fx.grantRole(teacherA.id, "TEACHER");
  await fx.assignBranch(teacherA.id, br.A);
  for (const [k, u] of Object.entries({ mca, sa, baA, baB, teacherA })) as[k as keyof typeof as] = await accessOf(u);
});

afterAll(async () => {
  if (studentIds.length) await db.delete(auditLogs).where(inArray(auditLogs.entityId, studentIds));
  if (branchIds.length) {
    await db.delete(auditLogs).where(inArray(auditLogs.branchId, branchIds));
    await db.delete(students).where(inArray(students.branchId, branchIds));
    await db.delete(userBranchScopes).where(inArray(userBranchScopes.branchId, branchIds));
  }
  await fx.cleanup();
  if (branchIds.length) await db.delete(branches).where(inArray(branches.id, branchIds));
});

describe("registering a student (ST-01, ST-02)", () => {
  it("assigns a unique institution-wide number and owning branch, and audits without personal data", async () => {
    const a = await newStudent();
    const b = await newStudent();
    expect(a.studentNumber).toMatch(STUDENT_NUMBER_PATTERN);
    expect(a.studentNumber).not.toBe(b.studentNumber);
    const [s] = await db.select().from(students).where(eq(students.id, a.studentId));
    expect(s).toMatchObject({ branchId: br.A, status: "ACTIVE", guardianName: "Hodan Ali", createdBy: as.baA.user.id });
    const [audit] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, a.studentId), eq(auditLogs.action, "student.registered")));
    expect(audit!.metadata).toEqual({ studentNumber: a.studentNumber, duplicateConfirmed: false });
  });

  it("requires identity and guardian details", async () => {
    const r = await register(as.baA, br.A, { firstName: "", guardianName: "", guardianPhone: "", gender: "" as never, dateOfBirth: "2999-01-01" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual(["dateOfBirth", "firstName", "gender", "guardianName", "guardianPhone"]);
  });

  it("only in the actor's own active branch, and only with students.create", async () => {
    expect((await register(as.baA, br.B)).ok).toBe(false); // not their branch
    expect((await register(as.teacherA, br.A)).ok).toBe(false); // view only
    expect((await register(as.mca, br.A)).ok).toBe(false); // Main Center views, branches register
    expect((await register(as.sa, br.B, { firstName: `SA${uid()}` })).ok).toBe(true);
    expect((await listRegistrationBranches(as.teacherA)).length).toBe(0);
  });

  it("warns about a possible duplicate and registers only once confirmed", async () => {
    const first = await newStudent({ firstName: "Duplicate", dateOfBirth: "2011-01-01" });
    const again = await register(as.baA, br.A, { firstName: "  duplicate ", dateOfBirth: "2011-01-01" });
    expect(again).toMatchObject({ ok: false, duplicate: { count: 1, inThisBranch: true, visibleNumbers: [first.studentNumber] } });
    // Another branch learns that a match exists, but not who it is.
    const elsewhere = await register(as.baB, br.B, { firstName: "Duplicate", dateOfBirth: "2011-01-01" });
    expect(elsewhere).toMatchObject({ ok: false, duplicate: { count: 1, inThisBranch: false, visibleNumbers: [] } });
    const confirmed = await register(as.baB, br.B, { firstName: "Duplicate", dateOfBirth: "2011-01-01" }, true);
    expect(confirmed.ok).toBe(true);
  });
});

describe("finding students (ST-05, ST-06)", () => {
  it("branch users see their branch only; Main Center sees all", async () => {
    const mine = await newStudent();
    const other = await register(as.baB, br.B, { firstName: `B${uid()}` });
    if (!other.ok) throw new Error("setup");
    const q = `Zzt${tag}`;
    const ids = async (a: Access, f = {}) => (await listStudents(a, { q, ...f })).rows.map((r) => r.id);
    expect(await ids(as.baA)).toContain(mine.studentId);
    expect(await ids(as.baA)).not.toContain(other.studentId);
    expect(await ids(as.teacherA)).toContain(mine.studentId);
    expect(await ids(as.mca)).toEqual(expect.arrayContaining([mine.studentId, other.studentId]));
    expect(await ids(as.mca, { branchId: br.B })).not.toContain(mine.studentId);
    expect(await ids(as.baA, { branchId: br.B })).toEqual([]); // a foreign branch filter matches nothing
    expect(await getStudentDetail(as.baA, other.studentId)).toBeNull();
  });

  it("searches by number, name and guardian phone digits", async () => {
    const s = await newStudent({ firstName: "Searchable", guardianPhone: "+252 (63) 777-4242" });
    const find = async (q: string) => (await listStudents(as.baA, { q })).rows.map((r) => r.id);
    expect(await find(s.studentNumber)).toContain(s.studentId);
    expect(await find(`searchable zzt${tag}`)).toContain(s.studentId);
    expect(await find("637774242")).toContain(s.studentId);
  });
});

describe("updating and status (ST-03, ST-04)", () => {
  it("edits the profile and records only the field names", async () => {
    const s = await newStudent();
    const r = await updateStudent(as.baA, s.studentId, profile({ firstName: "Edited", phone: "+252 61 222 3333" }));
    expect(r).toMatchObject({ ok: true, changed: true });
    const [audit] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, s.studentId), eq(auditLogs.action, "student.updated")));
    expect(audit!.metadata).toEqual({ fields: expect.arrayContaining(["firstName", "phone"]) });
    expect(JSON.stringify(audit!.metadata)).not.toContain("Edited");
    expect((await updateStudent(as.teacherA, s.studentId, profile({ firstName: "Nope" }))).ok).toBe(false);
    expect((await updateStudent(as.baB, s.studentId, profile({ firstName: "Nope" }))).ok).toBe(false);
  });

  it("status changes need a reason and follow the rules", async () => {
    const s = await newStudent();
    expect((await changeStudentStatus(as.baA, s.studentId, "WITHDRAWN", " ")).ok).toBe(false);
    expect((await changeStudentStatus(as.baA, s.studentId, "TRANSFERRED", "x")).ok).toBe(false);
    expect(await changeStudentStatus(as.baA, s.studentId, "GRADUATED", "Finished")).toMatchObject({ ok: true, status: "GRADUATED" });
    expect((await changeStudentStatus(as.baA, s.studentId, "ACTIVE", "Back")).ok).toBe(false); // graduation is final
    const d = await getStudentDetail(as.baA, s.studentId);
    expect(d!.statusChanges).toEqual([]);
    expect(d!.history[0]).toMatchObject({ action: "student.status_changed", metadata: { from: "ACTIVE", to: "GRADUATED", reason: "Finished" } });
  });

  it("a suspended branch's students are read-only", async () => {
    const r = await register(as.baA, br.S, { firstName: `Sus${uid()}` });
    if (!r.ok) throw new Error("setup");
    await db.update(branches).set({ status: "SUSPENDED" }).where(eq(branches.id, br.S));
    const baA = await accessOf(as.baA.user as U);
    expect(await updateStudent(baA, r.studentId, profile({ firstName: "Blocked" }))).toMatchObject({ ok: false, error: expect.stringContaining("read-only") });
    expect((await register(baA, br.S, { firstName: `New${uid()}` })).ok).toBe(false);
    const d = await getStudentDetail(baA, r.studentId);
    expect(d).toMatchObject({ canUpdate: false, statusChanges: [] });
  });
});

describe("students in other modules", () => {
  it("the dashboard counts active students by owning branch", async () => {
    const k = await getOverviewKpis(as.baB);
    const active = await db.select({ id: students.id }).from(students).where(and(eq(students.branchId, br.B), eq(students.status, "ACTIVE")));
    expect(active.length).toBeGreaterThan(0);
    expect(k.students!.active).toBe(active.length);
    expect(k.students!.scope).toEqual([br.B]);
  });

  it("a branch with active students cannot be archived", async () => {
    const r = await transitionBranch(as.mca, br.B, "archive", "Closing");
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("active student") });
  });
});
