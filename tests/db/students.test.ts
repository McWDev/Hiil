import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { auditLogs, branches, studentPhotos, students, userBranchScopes } from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import type { Access } from "@/src/modules/identity/rbac/policy";
import {
  changeStudentStatus,
  registerStudent,
  updateStudent,
  type ProfileInput,
} from "@/src/modules/students/commands";
import { getStudentDetail, listRegistrationBranches, listStudents, peekNextStudentNumber } from "@/src/modules/students/queries";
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

/** A full name with this run's unique surname. */
const nm = (first: string) => `${first} Zzt${tag}`;

const profile = (over: Partial<ProfileInput> = {}): ProfileInput => ({
  studentNumber: `ZZT-${uid()}`,
  fullName: nm("Amina"),
  dateOfBirth: "2012-03-04",
  placeOfBirth: "",
  gender: "FEMALE",
  bloodType: "",
  educationLevel: "",
  orphanStatus: "",
  previousSchool: "",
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
  const r = await register(as.baA, br.A, { fullName: nm(`S${uid()}`), ...over });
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
  it("keeps the Student ID that was typed, unique across the institution, and audits without personal data", async () => {
    const id = `ZZT-${uid()}`;
    const a = await newStudent({ studentNumber: `  ${id} ` });
    expect(a.studentNumber).toBe(id);
    // Taken anywhere, in any letter case: refused with a field error.
    const clash = await register(as.baB, br.B, { fullName: nm(`C${uid()}`), studentNumber: id.toLowerCase() });
    expect(!clash.ok && clash.fieldErrors?.studentNumber?.[0]).toContain("already used");
    const empty = await register(as.baA, br.A, { fullName: nm(`E${uid()}`), studentNumber: " " });
    expect(!empty.ok && empty.fieldErrors?.studentNumber).toBeTruthy();
    const spaced = await register(as.baA, br.A, { fullName: nm(`F${uid()}`), studentNumber: "A B" });
    expect(!spaced.ok && spaced.fieldErrors?.studentNumber?.[0]).toContain("no spaces");
    // The form's suggestion follows this year's highest serial.
    expect(await peekNextStudentNumber()).toMatch(STUDENT_NUMBER_PATTERN);
    const [s] = await db.select().from(students).where(eq(students.id, a.studentId));
    expect(s).toMatchObject({ branchId: br.A, status: "ACTIVE", guardianName: "Hodan Ali", createdBy: as.baA.user.id });
    const [audit] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, a.studentId), eq(auditLogs.action, "student.registered")));
    expect(audit!.metadata).toEqual({ studentNumber: a.studentNumber, duplicateConfirmed: false });
  });

  it("requires identity and guardian details", async () => {
    const r = await register(as.baA, br.A, { fullName: "", guardianName: "", guardianPhone: "", gender: "" as never, dateOfBirth: "2999-01-01" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual(["dateOfBirth", "fullName", "gender", "guardianName", "guardianPhone"]);
  });

  it("only in the actor's own active branch, and only with students.create", async () => {
    expect((await register(as.baA, br.B)).ok).toBe(false); // not their branch
    expect((await register(as.teacherA, br.A)).ok).toBe(false); // view only
    expect((await register(as.mca, br.A)).ok).toBe(false); // Main Center views, branches register
    expect((await register(as.sa, br.B, { fullName: nm(`SA${uid()}`) })).ok).toBe(true);
    expect((await listRegistrationBranches(as.teacherA)).length).toBe(0);
  });

  it("warns about a possible duplicate and registers only once confirmed", async () => {
    const first = await newStudent({ fullName: nm("Duplicate"), dateOfBirth: "2011-01-01" });
    const again = await register(as.baA, br.A, { fullName: nm("  duplicate "), dateOfBirth: "2011-01-01" });
    expect(again).toMatchObject({ ok: false, duplicate: { count: 1, inThisBranch: true, visibleNumbers: [first.studentNumber] } });
    // Another branch learns that a match exists, but not who it is.
    const elsewhere = await register(as.baB, br.B, { fullName: nm("Duplicate"), dateOfBirth: "2011-01-01" });
    expect(elsewhere).toMatchObject({ ok: false, duplicate: { count: 1, inThisBranch: false, visibleNumbers: [] } });
    const confirmed = await register(as.baB, br.B, { fullName: nm("Duplicate"), dateOfBirth: "2011-01-01" }, true);
    expect(confirmed.ok).toBe(true);
  });
});

describe("finding students (ST-05, ST-06)", () => {
  it("branch users see their branch only; Main Center sees all", async () => {
    const mine = await newStudent();
    const other = await register(as.baB, br.B, { fullName: nm(`B${uid()}`) });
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
    const s = await newStudent({ fullName: nm("Searchable"), guardianPhone: "+252 (63) 777-4242" });
    const find = async (q: string) => (await listStudents(as.baA, { q })).rows.map((r) => r.id);
    expect(await find(s.studentNumber)).toContain(s.studentId);
    expect(await find(`searchable zzt${tag}`)).toContain(s.studentId);
    expect(await find("637774242")).toContain(s.studentId);
  });
});

describe("updating and status (ST-03, ST-04)", () => {
  it("edits the profile and records only the field names", async () => {
    const s = await newStudent();
    const r = await updateStudent(as.baA, s.studentId, profile({ fullName: nm("Edited"), phone: "+252 61 222 3333" }));
    expect(r).toMatchObject({ ok: true, changed: true });
    const [audit] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, s.studentId), eq(auditLogs.action, "student.updated")));
    expect(audit!.metadata).toEqual({ fields: expect.arrayContaining(["fullName", "phone"]) });
    expect(JSON.stringify(audit!.metadata)).not.toContain("Edited");
    expect((await updateStudent(as.teacherA, s.studentId, profile({ fullName: nm("Nope") }))).ok).toBe(false);
    expect((await updateStudent(as.baB, s.studentId, profile({ fullName: nm("Nope") }))).ok).toBe(false);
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
    const r = await register(as.baA, br.S, { fullName: nm(`Sus${uid()}`) });
    if (!r.ok) throw new Error("setup");
    await db.update(branches).set({ status: "SUSPENDED" }).where(eq(branches.id, br.S));
    const baA = await accessOf(as.baA.user as U);
    expect(await updateStudent(baA, r.studentId, profile({ fullName: nm("Blocked") }))).toMatchObject({ ok: false, error: expect.stringContaining("read-only") });
    expect((await register(baA, br.S, { fullName: nm(`New${uid()}`) })).ok).toBe(false);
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

describe("profile details and photo", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 5, 6, 7, 8]);

  it("one full name of at least two words, single-spaced", async () => {
    const short = await register(as.baA, br.A, { fullName: "Amina" });
    expect(!short.ok && short.fieldErrors?.fullName?.[0]).toContain("at least two names");
    const r = await register(as.baA, br.A, { fullName: `  Amina   Ali  Zzt${tag}x ` });
    if (!r.ok) throw new Error(JSON.stringify(r));
    const [row] = await db.select().from(students).where(eq(students.id, r.studentId));
    expect(row!.fullName).toBe(`Amina Ali Zzt${tag}x`);
  });

  it("saves the new details and refuses values outside the lists", async () => {
    const bad = await register(as.baA, br.A, { fullName: nm(`Bad${uid()}`), bloodType: "C+" as never, orphanStatus: "MAYBE" as never });
    expect(!bad.ok && Object.keys(bad.fieldErrors ?? {}).sort()).toEqual(["bloodType", "orphanStatus"]);
    const r = await register(as.baA, br.A, {
      fullName: nm(`Full${uid()}`),
      placeOfBirth: "Hargeisa",
      bloodType: "O+",
      educationLevel: "PRIMARY",
      orphanStatus: "FATHER_DECEASED",
      previousSchool: "Sheikh Primary School",
    });
    if (!r.ok) throw new Error(JSON.stringify(r));
    const d = await getStudentDetail(as.baA, r.studentId);
    expect(d?.student).toMatchObject({ placeOfBirth: "Hargeisa", bloodType: "O+", educationLevel: "PRIMARY", orphanStatus: "FATHER_DECEASED", previousSchool: "Sheikh Primary School" });
    expect(d?.photoVersion).toBeNull();
  });

  it("stores a photo at registration, replaces and removes it on edit", async () => {
    const r = await registerStudent(as.baA, { ...profile({ fullName: nm(`Pic${uid()}`) }), branchId: br.A }, { photo: { contentType: "image/png", data: png } });
    if (!r.ok) throw new Error(JSON.stringify(r));
    studentIds.push(r.studentId);
    let [p] = await db.select().from(studentPhotos).where(eq(studentPhotos.studentId, r.studentId));
    expect(p).toMatchObject({ contentType: "image/png", sizeBytes: png.length });
    expect((await getStudentDetail(as.baA, r.studentId))?.photoVersion).toBeTruthy();

    const [cur] = await db.select().from(students).where(eq(students.id, r.studentId));
    const same = profile({ fullName: cur!.fullName, studentNumber: cur!.studentNumber });
    expect(await updateStudent(as.baA, r.studentId, same, { photo: { contentType: "image/jpeg", data: jpeg } })).toMatchObject({ ok: true, changed: true });
    [p] = await db.select().from(studentPhotos).where(eq(studentPhotos.studentId, r.studentId));
    expect(p!.contentType).toBe("image/jpeg");
    expect(Buffer.from(p!.data).equals(jpeg)).toBe(true);

    expect(await updateStudent(as.baA, r.studentId, same, { removePhoto: true })).toMatchObject({ ok: true, changed: true });
    expect(await db.select().from(studentPhotos).where(eq(studentPhotos.studentId, r.studentId))).toHaveLength(0);
    // Audit names the field, never the bytes.
    const audits = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, r.studentId), eq(auditLogs.action, "student.updated")));
    expect(audits.every((a) => JSON.stringify(a.metadata) === JSON.stringify({ fields: ["photo"] }))).toBe(true);
  });
});

describe("editing the Student ID", () => {
  it("can be corrected, but not to another student's ID", async () => {
    const a = await newStudent();
    const b = await newStudent();
    const [rowA] = await db.select().from(students).where(eq(students.id, a.studentId));
    const keep = { fullName: rowA!.fullName };
    const taken = await updateStudent(as.baA, a.studentId, profile({ ...keep, studentNumber: b.studentNumber }));
    expect(!taken.ok && taken.fieldErrors?.studentNumber?.[0]).toContain("already used");
    const fixed = `ZZT-${uid()}`;
    expect(await updateStudent(as.baA, a.studentId, profile({ ...keep, studentNumber: fixed }))).toMatchObject({ ok: true, changed: true });
    expect((await db.select().from(students).where(eq(students.id, a.studentId)))[0]!.studentNumber).toBe(fixed);
  });
});
