import "server-only";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  branches,
  payments,
  staff,
  studentCharges,
  studentEnrollments,
  students,
  userBranchScopes,
} from "@/src/shared/db/schema";
import { institution } from "@/src/shared/config";
import type { SessionUser } from "@/src/shared/auth/session";

export type OverviewKpis = {
  scope: "institution" | "branches";
  /** Branches this viewer may see (null = all, Main Center). */
  branchCount: number;
  activeStudents: number;
  activeBranches: number;
  pendingBranches: number;
  activeStaff: number;
  staffOnLeave: number;
  finance: {
    currency: string;
    collectedThisMonth: number;
    paymentsThisMonth: number;
    outstanding: number;
  };
};

/**
 * Headline figures for the dashboard, scoped on the server
 * (docs/RBAC_SECURITY.md §4): Main Center sees the institution; everyone else
 * sees only branches assigned to them in user_branch_scopes.
 * Money is summed in PostgreSQL numeric and only converted for display.
 */
export async function getOverviewKpis(viewer: SessionUser): Promise<OverviewKpis> {
  const currency = institution.currency;

  let scoped: string[] | null = null; // null = all branches
  if (!viewer.isMainCenter) {
    const rows = await db
      .select({ id: userBranchScopes.branchId })
      .from(userBranchScopes)
      .where(eq(userBranchScopes.userId, viewer.id));
    scoped = rows.map((r) => r.id);
    if (scoped.length === 0) return empty("branches", currency);
  }

  const inScope = (col: Parameters<typeof inArray>[0]): SQL => (scoped ? inArray(col, scoped) : sql`true`);
  const monthStart = sql`date_trunc('month', now())`;

  const [[br], [stu], [stf], [paid], [owed]] = await Promise.all([
    db
      .select({
        active: sql<number>`count(*) filter (where ${branches.status} = 'ACTIVE')::int`,
        pending: sql<number>`count(*) filter (where ${branches.status} = 'PENDING_APPROVAL')::int`,
      })
      .from(branches)
      .where(inScope(branches.id)),

    // Main Center: every ACTIVE student. Branches: ACTIVE students with an ACTIVE enrollment there.
    scoped
      ? db
          .select({ n: sql<number>`count(distinct ${studentEnrollments.studentId})::int` })
          .from(studentEnrollments)
          .innerJoin(students, eq(students.id, studentEnrollments.studentId))
          .where(
            and(
              eq(studentEnrollments.status, "ACTIVE"),
              eq(students.status, "ACTIVE"),
              inArray(studentEnrollments.branchId, scoped),
            ),
          )
      : db
          .select({ n: sql<number>`count(*)::int` })
          .from(students)
          .where(eq(students.status, "ACTIVE")),

    db
      .select({
        active: sql<number>`count(*) filter (where ${staff.employmentStatus} = 'ACTIVE')::int`,
        onLeave: sql<number>`count(*) filter (where ${staff.employmentStatus} = 'ON_LEAVE')::int`,
      })
      .from(staff)
      .where(inScope(staff.branchId)),

    db
      .select({
        total: sql<string>`coalesce(sum(${payments.amount}), 0)::text`,
        count: sql<number>`count(*)::int`,
      })
      .from(payments)
      .where(
        and(
          eq(payments.status, "POSTED"),
          eq(payments.currency, currency),
          sql`${payments.receivedAt} >= ${monthStart}`,
          inScope(payments.branchId),
        ),
      ),

    // Outstanding = open/partial charges minus what POSTED payments have allocated to them.
    db
      .select({
        // Explicit aliases: Drizzle renders bare column names in select lists, which
        // would be ambiguous ("amount") inside this correlated subquery.
        total: sql<string>`coalesce(sum("student_charges"."amount" - coalesce((
          select sum(pa."amount")
          from "payment_allocations" pa
          join "payments" p on p."id" = pa."payment_id"
          where pa."charge_id" = "student_charges"."id" and p."status" = 'POSTED'
        ), 0)), 0)::text`,
      })
      .from(studentCharges)
      .where(
        and(
          inArray(studentCharges.status, ["OPEN", "PARTIAL"]),
          eq(studentCharges.currency, currency),
          inScope(studentCharges.branchId),
        ),
      ),
  ]);

  return {
    scope: scoped ? "branches" : "institution",
    branchCount: scoped ? scoped.length : (br?.active ?? 0) + (br?.pending ?? 0),
    activeStudents: stu?.n ?? 0,
    activeBranches: br?.active ?? 0,
    pendingBranches: br?.pending ?? 0,
    activeStaff: stf?.active ?? 0,
    staffOnLeave: stf?.onLeave ?? 0,
    finance: {
      currency,
      collectedThisMonth: Number(paid?.total ?? 0),
      paymentsThisMonth: paid?.count ?? 0,
      outstanding: Math.max(0, Number(owed?.total ?? 0)),
    },
  };
}

function empty(scope: OverviewKpis["scope"], currency: string): OverviewKpis {
  return {
    scope,
    branchCount: 0,
    activeStudents: 0,
    activeBranches: 0,
    pendingBranches: 0,
    activeStaff: 0,
    staffOnLeave: 0,
    finance: { currency, collectedThisMonth: 0, paymentsThisMonth: 0, outstanding: 0 },
  };
}
