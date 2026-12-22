import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db } from "@/src/shared/db/client";
import * as S from "@/src/shared/db/schema";
import { getOverviewKpis, type OverviewKpis } from "@/src/modules/reporting/overview";
import { uid, userFixtures } from "../support/db-fixtures";

/**
 * Seeds two active branches (A, B) and one pending branch, then checks the
 * dashboard figures for a Main Center user, a user scoped to branch A, and a
 * user with no branch. Main Center figures are checked as ">=", since the
 * shared database may hold other data.
 */
const fx = userFixtures();
const tag = `ZZT${uid()}`;
type IdTable = PgTable & { id: PgColumn };
const created: { table: IdTable; ids: string[] }[] = [];
const track = async <T extends { id: string }>(table: IdTable, rows: Promise<T[]>) => {
  const [row] = await rows;
  let bucket = created.find((c) => c.table === table);
  if (!bucket) created.push((bucket = { table, ids: [] }));
  bucket.ids.push(row!.id);
  return row!;
};

const viewers: Record<"main" | "branch" | "none", OverviewKpis> = {} as never;

beforeAll(async () => {
  const mc = await fx.createUser({ isMainCenter: true });
  const bu = await fx.createUser();
  const nobody = await fx.createUser();

  const A = await track(S.branches, db.insert(S.branches).values({ code: `${tag}-A`, name: "Test A", status: "ACTIVE" }).returning());
  const B = await track(S.branches, db.insert(S.branches).values({ code: `${tag}-B`, name: "Test B", status: "ACTIVE" }).returning());
  await track(S.branches, db.insert(S.branches).values({ code: `${tag}-C`, name: "Test C", status: "PENDING_APPROVAL" }).returning());
  await db.insert(S.userBranchScopes).values({ userId: bu.id, branchId: A.id });

  const year = await track(S.academicYears, db.insert(S.academicYears).values({ name: `${tag} year`, startsOn: "2026-01-01", endsOn: "2026-12-31" }).returning());
  const term = await track(S.terms, db.insert(S.terms).values({ academicYearId: year.id, name: "T1", startsOn: "2026-01-01", endsOn: "2026-06-30" }).returning());
  const sec = {
    [A.id]: await track(S.classSections, db.insert(S.classSections).values({ branchId: A.id, academicYearId: year.id, name: `${tag} A1` }).returning()),
    [B.id]: await track(S.classSections, db.insert(S.classSections).values({ branchId: B.id, academicYearId: year.id, name: `${tag} B1` }).returning()),
  };

  const students = [];
  for (const [n, status, br] of [["1", "ACTIVE", A], ["2", "ACTIVE", A], ["3", "WITHDRAWN", A], ["4", "ACTIVE", B]] as const) {
    const s = await track(S.students, db.insert(S.students).values({ studentNumber: `${tag}-${n}`, firstName: "S", lastName: n, status }).returning());
    await track(S.studentEnrollments, db.insert(S.studentEnrollments).values({ studentId: s.id, branchId: br.id, classSectionId: sec[br.id]!.id, termId: term.id, startsOn: "2026-01-10" }).returning());
    students.push(s);
  }
  const s1 = students[0]!;

  for (const [n, br, st] of [["1", A, "ACTIVE"], ["2", A, "ON_LEAVE"], ["3", B, "ACTIVE"], ["4", B, "TERMINATED"], ["5", A, "ACTIVE"]] as const) {
    await track(S.staff, db.insert(S.staff).values({ staffNumber: `${tag}-ST${n}`, branchId: br.id, fullName: `Staff ${n}`, employmentStatus: st }).returning());
  }

  const fee = await track(S.feeCategories, db.insert(S.feeCategories).values({ code: `${tag}-FEE`, name: "Tuition" }).returning());
  const charge = (br: { id: string }, amount: string, status: "OPEN" | "PARTIAL" | "PAID") =>
    track(S.studentCharges, db.insert(S.studentCharges).values({ studentId: s1.id, branchId: br.id, feeCategoryId: fee.id, amount, currency: "USD", status }).returning());
  const chA = await charge(A, "500.00", "PARTIAL");
  await charge(B, "300.00", "OPEN");
  await charge(A, "999.00", "PAID");

  const pay = (n: string, br: { id: string }, amount: string, extra: Partial<typeof S.payments.$inferInsert> = {}) =>
    track(S.payments, db.insert(S.payments).values({ receiptNumber: `${tag}-R${n}`, studentId: s1.id, branchId: br.id, amount, currency: "USD", method: "CASH", receivedBy: mc.id, ...extra }).returning());
  const p1 = await pay("1", A, "200.00");
  await db.insert(S.paymentAllocations).values({ paymentId: p1.id, chargeId: chA.id, amount: "200.00" });
  await pay("2", B, "150.50");
  await pay("3", A, "1000.00", { receivedAt: sql`now() - interval '40 days'` as unknown as Date }); // last month
  await pay("4", A, "70.00", { status: "REVERSED" });

  const asViewer = (u: { id: string; username: string; fullName: string; isMainCenter: boolean }) =>
    getOverviewKpis({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });
  viewers.main = await asViewer(mc);
  viewers.branch = await asViewer(bu);
  viewers.none = await asViewer(nobody);
});

afterAll(async () => {
  const ids = (t: IdTable) => created.find((c) => c.table === t)?.ids ?? [];
  const del = async (t: IdTable) => ids(t).length && (await db.delete(t).where(inArray(t.id, ids(t))));
  if (ids(S.payments).length) {
    await db.delete(S.paymentAllocations).where(inArray(S.paymentAllocations.paymentId, ids(S.payments)));
  }
  for (const t of [S.payments, S.studentCharges, S.feeCategories, S.studentEnrollments, S.classSections, S.terms, S.academicYears, S.staff, S.students]) {
    await del(t);
  }
  await fx.cleanup(); // users + their branch scopes + audit rows
  await del(S.branches);
});

describe("dashboard KPIs (getOverviewKpis)", () => {
  it("Main Center sees the whole institution", () => {
    const k = viewers.main;
    expect(k.scope).toBe("institution");
    expect(k.activeStudents).toBeGreaterThanOrEqual(3);
    expect(k.activeBranches).toBeGreaterThanOrEqual(2);
    expect(k.pendingBranches).toBeGreaterThanOrEqual(1);
    expect(k.activeStaff).toBeGreaterThanOrEqual(3);
    expect(k.finance.collectedThisMonth).toBeGreaterThanOrEqual(350.5);
    expect(k.finance.outstanding).toBeGreaterThanOrEqual(600);
  });

  it("a branch user only sees their branch", () => {
    const k = viewers.branch;
    expect(k).toMatchObject({ scope: "branches", branchCount: 1, activeBranches: 1, pendingBranches: 0 });
    expect(k.activeStudents).toBe(2); // withdrawn and other-branch students excluded
    expect(k.activeStaff).toBe(2);
    expect(k.staffOnLeave).toBe(1);
  });

  it("finance: collected this month excludes last month and reversed payments", () => {
    expect(viewers.branch.finance).toMatchObject({ currency: "USD", collectedThisMonth: 200, paymentsThisMonth: 1 });
  });

  it("finance: outstanding = open/partial charges minus posted allocations", () => {
    expect(viewers.branch.finance.outstanding).toBe(300);
  });

  it("a user without a branch sees zeros", () => {
    const k = viewers.none;
    expect([k.branchCount, k.activeStudents, k.activeStaff, k.finance.collectedThisMonth, k.finance.outstanding]).toEqual([0, 0, 0, 0, 0]);
  });
});
