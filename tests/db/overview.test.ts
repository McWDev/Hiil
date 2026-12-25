import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db } from "@/src/shared/db/client";
import * as S from "@/src/shared/db/schema";
import { getOverviewKpis, type OverviewKpis } from "@/src/modules/reporting/overview";
import {
  getApprovalQueue,
  getBranchBreakdown,
  listFilterBranches,
  resolveBranchFilter,
} from "@/src/modules/reporting/branches";
import type { Access } from "@/src/modules/identity/rbac/policy";
import { loadAccess } from "@/src/modules/identity/rbac/access";
import { uid, userFixtures } from "../support/db-fixtures";

/**
 * Seeds two active branches (A, B) and one pending branch, then checks the
 * dashboard figures per role: Super Admin (institution-wide), Branch Admin of
 * branch A, Cashier of branch A (no finance/staff/branch figures), a Branch
 * Admin with no branch, and an account with no role. Institution figures are
 * checked as ">=", since the shared database may hold other data.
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

type Viewer = "main" | "branch" | "cashier" | "noBranch" | "noRole";
const viewers: Record<Viewer, OverviewKpis> = {} as never;
const acc: Record<Viewer, Access> = {} as never;
const br = { A: "", B: "", C: "" };

beforeAll(async () => {
  const mc = await fx.createUser({ isMainCenter: true });
  const bu = await fx.createUser();
  const cashier = await fx.createUser();
  const noBranch = await fx.createUser();
  const noRole = await fx.createUser();
  await fx.grantRole(mc.id, "SUPER_ADMIN");
  await fx.grantRole(bu.id, "BRANCH_ADMIN");
  await fx.grantRole(cashier.id, "CASHIER");
  await fx.grantRole(noBranch.id, "BRANCH_ADMIN");

  const A = await track(S.branches, db.insert(S.branches).values({ code: `${tag}-A`, name: "Test A", status: "ACTIVE" }).returning());
  const B = await track(S.branches, db.insert(S.branches).values({ code: `${tag}-B`, name: "Test B", status: "ACTIVE" }).returning());
  const C = await track(S.branches, db.insert(S.branches).values({ code: `${tag}-C`, name: "Test C", status: "PENDING_APPROVAL" }).returning());
  Object.assign(br, { A: A.id, B: B.id, C: C.id });
  await fx.assignBranch(bu.id, A.id);
  await fx.assignBranch(cashier.id, A.id);
  await fx.assignBranch(noRole.id, A.id); // a branch alone grants nothing

  const year = await track(S.academicYears, db.insert(S.academicYears).values({ name: `${tag} year`, startsOn: "2026-01-01", endsOn: "2026-12-31" }).returning());
  const term = await track(S.terms, db.insert(S.terms).values({ academicYearId: year.id, name: "T1", startsOn: "2026-01-01", endsOn: "2026-06-30" }).returning());
  const sec = {
    [A.id]: await track(S.classSections, db.insert(S.classSections).values({ branchId: A.id, academicYearId: year.id, name: `${tag} A1` }).returning()),
    [B.id]: await track(S.classSections, db.insert(S.classSections).values({ branchId: B.id, academicYearId: year.id, name: `${tag} B1` }).returning()),
  };

  const students = [];
  for (const [n, status, br] of [["1", "ACTIVE", A], ["2", "ACTIVE", A], ["3", "WITHDRAWN", A], ["4", "ACTIVE", B]] as const) {
    const s = await track(S.students, db.insert(S.students).values({ studentNumber: `${tag}-${n}`, branchId: br.id, firstName: "S", lastName: n, status }).returning());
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

  const users = { main: mc, branch: bu, cashier, noBranch, noRole };
  for (const [k, u] of Object.entries(users) as [Viewer, typeof mc][]) {
    acc[k] = await loadAccess({ id: u.id, username: u.username, fullName: u.fullName, isMainCenter: u.isMainCenter });
    viewers[k] = await getOverviewKpis(acc[k]);
  }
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
  it("Super Admin sees the whole institution", () => {
    const k = viewers.main;
    expect(k.students?.scope).toBe("all");
    expect(k.students!.active).toBeGreaterThanOrEqual(3);
    expect(k.branches!.active).toBeGreaterThanOrEqual(2);
    expect(k.branches!.pending).toBeGreaterThanOrEqual(1);
    expect(k.staff!.active).toBeGreaterThanOrEqual(3);
    expect(k.finance!.collectedThisMonth).toBeGreaterThanOrEqual(350.5);
    expect(k.finance!.outstanding).toBeGreaterThanOrEqual(600);
  });

  it("a Branch Admin only sees their branch", () => {
    const k = viewers.branch;
    expect(k.students).toMatchObject({ active: 2 }); // withdrawn and other-branch students excluded
    expect(k.branches).toMatchObject({ active: 1, pending: 0 });
    expect(k.staff).toMatchObject({ active: 2, onLeave: 1 });
    expect(k.students!.scope).toHaveLength(1);
  });

  it("finance: collected this month excludes last month and reversed payments", () => {
    expect(viewers.branch.finance).toMatchObject({ currency: "USD", collectedThisMonth: 200, paymentsThisMonth: 1 });
  });

  it("finance: outstanding = open/partial charges minus posted allocations", () => {
    expect(viewers.branch.finance!.outstanding).toBe(300);
  });

  it("a Cashier sees students only: no finance report, staff or branch figures", () => {
    const k = viewers.cashier;
    expect(k.students).toMatchObject({ active: 2 });
    expect([k.finance, k.staff, k.branches]).toEqual([null, null, null]);
  });

  it("a branch role with no branch assigned sees zeros", () => {
    const k = viewers.noBranch;
    expect(k.students).toEqual({ scope: [], active: 0 });
    expect(k.finance).toMatchObject({ scope: [], collectedThisMonth: 0, outstanding: 0 });
  });

  it("an account with no role sees nothing, even with a branch assigned", () => {
    expect(viewers.noRole).toEqual({ students: null, branches: null, staff: null, finance: null });
  });
});

describe("central dashboard (BR-06)", () => {
  it("Main Center sees a row per operating branch, pending ones excluded", async () => {
    const { rows } = await getBranchBreakdown(acc.main);
    const a = rows.find((r) => r.id === br.A);
    const b = rows.find((r) => r.id === br.B);
    expect(rows.find((r) => r.id === br.C)).toBeUndefined();
    expect(a).toMatchObject({ activeStudents: 2, activeStaff: 2, onLeave: 1, collectedThisMonth: 200, outstanding: 300, users: 3 });
    expect(b).toMatchObject({ activeStudents: 1, activeStaff: 1, onLeave: 0, collectedThisMonth: 150.5, outstanding: 300 });
  });

  it("filtering by a branch gives that branch's figures", async () => {
    const k = await getOverviewKpis(acc.main, br.A);
    expect(k.students).toMatchObject({ scope: [br.A], active: 2 });
    expect(k.staff).toMatchObject({ active: 2, onLeave: 1 });
    expect(k.finance).toMatchObject({ collectedThisMonth: 200, outstanding: 300 });
    const only = await getBranchBreakdown(acc.main, br.B);
    expect(only.rows.map((r) => r.id)).toEqual([br.B]);
  });

  it("the filter only accepts the viewer's own operating branches", async () => {
    expect((await resolveBranchFilter(acc.main, br.B))?.id).toBe(br.B);
    expect(await resolveBranchFilter(acc.main, br.C)).toBeNull(); // pending
    expect(await resolveBranchFilter(acc.branch, br.B)).toBeNull(); // not theirs
    expect(await resolveBranchFilter(acc.branch, "nonsense")).toBeNull();
    expect(await resolveBranchFilter(acc.branch, [br.A, br.B])).toBeNull();
    expect((await resolveBranchFilter(acc.branch, br.A))?.id).toBe(br.A);
  });

  it("a Branch Admin's breakdown holds only their branch", async () => {
    const { rows } = await getBranchBreakdown(acc.branch);
    expect(rows.map((r) => r.id)).toEqual([br.A]);
    expect((await listFilterBranches(acc.branch)).map((b) => b.id)).toEqual([br.A]);
  });

  it("figures without permission stay hidden", async () => {
    expect((await getBranchBreakdown(acc.cashier)).rows).toEqual([]); // no branches.view
    expect(await listFilterBranches(acc.noRole)).toEqual([]);
    expect(await listFilterBranches(acc.noBranch)).toEqual([]);
  });

  it("only Main Center approvers get the approvals queue", async () => {
    const q = await getApprovalQueue(acc.main, 500);
    expect(q!.items.map((i) => i.href)).toContain(`/branches/${br.C}`);
    expect(q!.total).toBeGreaterThanOrEqual(1);
    expect(await getApprovalQueue(acc.branch)).toBeNull();
  });
});
