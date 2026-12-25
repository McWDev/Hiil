import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, or } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  auditLogs,
  branches,
  classSections,
  studentEnrollments,
  studentTransfers,
  students,
  terms,
  userBranchScopes,
} from "@/src/shared/db/schema";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { createAcademicYear, createClassSection, createTerm } from "@/src/modules/academics/commands";
import { enrollStudents } from "@/src/modules/academics/enrollments";
import { changeStudentStatus } from "@/src/modules/students/commands";
import { canViewStudent } from "@/src/modules/students/queries";
import {
  approveTransfer,
  cancelTransfer,
  getStudentTransfers,
  listTransfers,
  rejectTransfer,
  requestTransfer,
} from "@/src/modules/students/transfers";
import { getApprovalQueue } from "@/src/modules/reporting/branches";
import { transitionBranch } from "@/src/modules/branches/commands";
import { uid, userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
const as: Record<"mca" | "baA" | "baB" | "baC" | "amA" | "amB", Access> = {} as never;
const ids = { years: [] as string[], branches: [] as string[], students: [] as string[] };
const br = { A: "", B: "", C: "", S: "" };
// Far-future years so tests never overlap real calendar data in a shared database.
const base = 2200 + Math.floor(Math.random() * 700);

type U = { id: string; username: string; fullName: string; isMainCenter: boolean };
const accessOf = (u: U) => loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });

async function student(branchId: string) {
  const [s] = await db
    .insert(students)
    .values({ studentNumber: `ZZT-${uid()}`, branchId, firstName: "Zz", lastName: `T${uid()}` })
    .returning();
  ids.students.push(s!.id);
  return s!.id;
}
const transfer = async (id: string) => (await db.select().from(studentTransfers).where(eq(studentTransfers.id, id)))[0]!;

let year = { id: "", term: "" };

beforeAll(async () => {
  const rows = await db
    .insert(branches)
    .values([
      { code: `ZZT-TA${uid()}`, name: "Tr A", status: "ACTIVE" },
      { code: `ZZT-TB${uid()}`, name: "Tr B", status: "ACTIVE" },
      { code: `ZZT-TC${uid()}`, name: "Tr C", status: "ACTIVE" },
      { code: `ZZT-TS${uid()}`, name: "Tr Suspended", status: "SUSPENDED" },
    ])
    .returning();
  Object.assign(br, { A: rows[0]!.id, B: rows[1]!.id, C: rows[2]!.id, S: rows[3]!.id });
  ids.branches.push(br.A, br.B, br.C, br.S);
  const mca = await fx.createUser({ isMainCenter: true });
  await fx.grantRole(mca.id, "MAIN_CENTER_ADMIN");
  const users: Record<string, U> = { mca };
  for (const [k, role, b] of [
    ["baA", "BRANCH_ADMIN", br.A],
    ["baB", "BRANCH_ADMIN", br.B],
    ["baC", "BRANCH_ADMIN", br.C],
    ["amA", "ACADEMIC_MANAGER", br.A],
    ["amB", "ACADEMIC_MANAGER", br.B],
  ] as const) {
    const u = await fx.createUser();
    await fx.grantRole(u.id, role);
    await fx.assignBranch(u.id, b);
    users[k] = u;
  }
  for (const [k, u] of Object.entries(users)) as[k as keyof typeof as] = await accessOf(u);

  const y = await createAcademicYear(as.mca, { name: `ZZT ${uid()}`, startsOn: `${base}-09-01`, endsOn: `${base + 1}-06-30` });
  if (!y.ok) throw new Error("year");
  ids.years.push(y.yearId);
  const t = await createTerm(as.mca, y.yearId, { name: "Term 1", startsOn: `${base}-09-01`, endsOn: `${base}-12-20` });
  if (!t.ok) throw new Error("term");
  year = { id: y.yearId, term: t.termId };
});

afterAll(async () => {
  if (ids.students.length) {
    await db.delete(studentTransfers).where(inArray(studentTransfers.studentId, ids.students));
    await db.delete(studentEnrollments).where(inArray(studentEnrollments.studentId, ids.students));
    await db.delete(auditLogs).where(or(inArray(auditLogs.entityId, ids.students), inArray(auditLogs.branchId, ids.branches)));
    await db.delete(students).where(inArray(students.id, ids.students));
  }
  const termIds = (await db.select({ id: terms.id }).from(terms).where(inArray(terms.academicYearId, ids.years))).map((t) => t.id);
  const classIds = (await db.select({ id: classSections.id }).from(classSections).where(inArray(classSections.branchId, ids.branches))).map((c) => c.id);
  const all = [...ids.years, ...termIds, ...classIds, ...ids.branches];
  await db.delete(auditLogs).where(or(inArray(auditLogs.entityId, all), inArray(auditLogs.branchId, ids.branches)));
  await db.delete(classSections).where(inArray(classSections.branchId, ids.branches));
  await db.delete(terms).where(inArray(terms.academicYearId, ids.years));
  await db.delete(academicYears).where(inArray(academicYears.id, ids.years));
  // Scopes point at the branches and an archived branch points at its decider: scopes, then branches, then users.
  await db.delete(userBranchScopes).where(inArray(userBranchScopes.branchId, ids.branches));
  await db.delete(branches).where(inArray(branches.id, ids.branches));
  await fx.cleanup();
});

describe("requesting", () => {
  it("the source branch asks; destination, reason and student are checked", async () => {
    const s = await student(br.A);
    expect((await requestTransfer(as.baB, s, { toBranchId: br.C, reason: "x" })).ok).toBe(false); // not their student
    expect((await requestTransfer(as.baA, s, { toBranchId: br.B, reason: " " })).ok).toBe(false);
    const same = await requestTransfer(as.baA, s, { toBranchId: br.A, reason: "Moving" });
    expect(!same.ok && same.fieldErrors?.toBranchId).toBeTruthy();
    const suspended = await requestTransfer(as.baA, s, { toBranchId: br.S, reason: "Moving" });
    expect(!suspended.ok && suspended.fieldErrors?.toBranchId?.[0]).toContain("active branch");

    const r = await requestTransfer(as.baA, s, { toBranchId: br.B, reason: "Family moved" });
    expect(r.ok).toBe(true);
    const dup = await requestTransfer(as.amA, s, { toBranchId: br.C, reason: "Again" });
    expect(!dup.ok && dup.error).toContain("already waiting");

    // Both branches see it; an unrelated branch does not.
    expect((await listTransfers(as.baA)).some((t) => t.studentId === s)).toBe(true);
    expect((await listTransfers(as.baB)).some((t) => t.studentId === s)).toBe(true);
    expect((await listTransfers(as.baC)).some((t) => t.studentId === s)).toBe(false);
    // It waits in Main Center's queue.
    const queue = await getApprovalQueue(as.mca, 100);
    expect(queue?.items.some((q) => q.kind === "transfer" && q.href === `/students/${s}`)).toBe(true);
    expect(await getApprovalQueue(as.baA)).toBeNull();
  });

  it("only active students; a withdrawn student's request is withdrawn too", async () => {
    const s = await student(br.A);
    const r = await requestTransfer(as.baA, s, { toBranchId: br.B, reason: "Moving" });
    if (!r.ok) throw new Error("setup");
    expect((await changeStudentStatus(as.baA, s, "WITHDRAWN", "Left")).ok).toBe(true);
    expect((await transfer(r.transferId)).status).toBe("CANCELLED");
    const again = await requestTransfer(as.baA, s, { toBranchId: br.B, reason: "Moving" });
    expect(!again.ok && again.error).toContain("Only active students");
  });
});

describe("deciding", () => {
  it("branches cannot decide; approval moves the student with their history", async () => {
    const cA = await createClassSection(as.amA, { branchId: br.A, academicYearId: year.id, name: `A ${uid()}`, programId: "", capacity: "" });
    const cB = await createClassSection(as.amB, { branchId: br.B, academicYearId: year.id, name: `B ${uid()}`, programId: "", capacity: "" });
    if (!cA.ok || !cB.ok) throw new Error("setup");
    const s = await student(br.A);
    expect((await enrollStudents(as.amA, { classId: cA.classId, termId: year.term, studentIds: [s] })).ok).toBe(true);
    const r = await requestTransfer(as.baA, s, { toBranchId: br.B, reason: "Family moved" });
    if (!r.ok) throw new Error("setup");

    expect((await approveTransfer(as.baA, r.transferId, {})).ok).toBe(false);
    expect((await approveTransfer(as.baB, r.transferId, {})).ok).toBe(false);
    const wrongClass = await approveTransfer(as.mca, r.transferId, { placement: `${cA.classId}:${year.term}` });
    expect(!wrongClass.ok && wrongClass.fieldErrors?.placement?.[0]).toContain("Tr B");

    const ok = await approveTransfer(as.mca, r.transferId, { placement: `${cB.classId}:${year.term}`, reason: "Approved" });
    expect(ok.ok).toBe(true);
    const [moved] = await db.select().from(students).where(eq(students.id, s));
    expect(moved!.branchId).toBe(br.B);
    expect(moved!.status).toBe("ACTIVE");
    const enr = await db.select().from(studentEnrollments).where(eq(studentEnrollments.studentId, s));
    expect(enr.find((e) => e.classSectionId === cA.classId)).toMatchObject({ status: "TRANSFERRED", endReason: "Transferred to Tr B" });
    expect(enr.find((e) => e.classSectionId === cB.classId)).toMatchObject({ status: "ACTIVE", branchId: br.B });
    const t = await transfer(r.transferId);
    expect(t).toMatchObject({ status: "COMPLETED", decisionBy: as.mca.user.id });
    expect(t.fromEnrollmentId && t.toEnrollmentId).toBeTruthy();
    const audit = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, s), eq(auditLogs.action, "student.transferred")));
    expect(audit).toHaveLength(1);

    // The destination now owns the student; the source keeps the transfer record (ST-08).
    expect(canViewStudent(as.baB, moved!)).toBe(true);
    expect(canViewStudent(as.baA, moved!)).toBe(false);
    expect((await listTransfers(as.baA)).find((x) => x.id === r.transferId)?.status).toBe("COMPLETED");
    expect((await getStudentTransfers(s))[0]?.status).toBe("COMPLETED");
    // Decided once: cannot be decided again.
    expect(await rejectTransfer(as.mca, r.transferId, "No")).toMatchObject({ ok: false, error: expect.stringContaining("already completed") });
  });

  it("approval without a class leaves the student unplaced", async () => {
    const s = await student(br.A);
    const r = await requestTransfer(as.baA, s, { toBranchId: br.C, reason: "Closer to home" });
    if (!r.ok) throw new Error("setup");
    expect((await approveTransfer(as.mca, r.transferId, {})).ok).toBe(true);
    expect(await db.select().from(studentEnrollments).where(eq(studentEnrollments.studentId, s))).toHaveLength(0);
    expect((await transfer(r.transferId)).toEnrollmentId).toBeNull();
  });

  it("rejection needs a reason and leaves the student where they are", async () => {
    const s = await student(br.A);
    const r = await requestTransfer(as.baA, s, { toBranchId: br.B, reason: "Moving" });
    if (!r.ok) throw new Error("setup");
    expect((await rejectTransfer(as.baA, r.transferId, "No")).ok).toBe(false);
    const noReason = await rejectTransfer(as.mca, r.transferId, " ");
    expect(!noReason.ok && noReason.fieldErrors?.reason).toBeTruthy();
    expect((await rejectTransfer(as.mca, r.transferId, "Branch B is full")).ok).toBe(true);
    expect(await transfer(r.transferId)).toMatchObject({ status: "REJECTED", decisionReason: "Branch B is full" });
    expect((await db.select().from(students).where(eq(students.id, s)))[0]!.branchId).toBe(br.A);
  });

  it("the asking branch can withdraw; the destination cannot", async () => {
    const s = await student(br.A);
    const r = await requestTransfer(as.baA, s, { toBranchId: br.B, reason: "Moving" });
    if (!r.ok) throw new Error("setup");
    expect((await cancelTransfer(as.baB, r.transferId)).ok).toBe(false);
    expect((await cancelTransfer(as.baC, r.transferId)).ok).toBe(false);
    expect((await cancelTransfer(as.baA, r.transferId)).ok).toBe(true);
    expect((await transfer(r.transferId)).status).toBe("CANCELLED");
  });

  it("archiving the destination withdraws transfers waiting for it", async () => {
    const [d] = await db.insert(branches).values({ code: `ZZT-TD${uid()}`, name: "Tr D", status: "ACTIVE" }).returning();
    ids.branches.push(d!.id);
    const s = await student(br.A);
    const r = await requestTransfer(as.baA, s, { toBranchId: d!.id, reason: "Moving" });
    if (!r.ok) throw new Error("setup");
    const archived = await transitionBranch(as.mca, d!.id, "archive", "Closing");
    expect(archived.ok).toBe(true);
    expect(await transfer(r.transferId)).toMatchObject({ status: "CANCELLED", decisionReason: "Destination branch archived" });
  });
});
