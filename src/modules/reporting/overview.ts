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
} from "@/src/shared/db/schema";
import { institution } from "@/src/shared/config";
import type { Permission } from "@/src/modules/identity/rbac/catalog";
import type { Access } from "@/src/modules/identity/rbac/policy";

import { narrowScope, type KpiScope } from "./scope";

export type { KpiScope };

export type OverviewKpis = {
  /** Each figure is null when the viewer lacks its permission (the card is not shown). */
  students: { scope: KpiScope; active: number } | null;
  branches: { scope: KpiScope; active: number; pending: number } | null;
  staff: { scope: KpiScope; active: number; onLeave: number } | null;
  finance: {
    scope: KpiScope;
    currency: string;
    collectedThisMonth: number;
    paymentsThisMonth: number;
    outstanding: number;
  } | null;
};

/** The scope of one dashboard figure: null if the viewer may not see it at all. */
function figureScope(access: Access, permission: Permission): KpiScope | null {
  if (access.institution.has(permission)) return "all";
  if (access.branch.has(permission)) return access.branchIds;
  return null;
}


/**
 * Headline figures for the dashboard, scoped on the server (docs/RBAC_SECURITY.md §1, §4).
 * Each figure needs its own permission, and covers the whole institution or only
 * the viewer's assigned branches depending on the role that grants it:
 *   students → students.view · branches → branches.view
 *   staff → hrm.staff.view · finance → reports.finance.view
 * `branchId` (already checked by the caller) narrows every figure to that branch.
 * Money is summed in PostgreSQL numeric and only converted for display.
 */
export async function getOverviewKpis(access: Access, branchId: string | null = null): Promise<OverviewKpis> {
  const currency = institution.currency;
  const scopes = {
    students: narrowScope(figureScope(access, "students.view"), branchId),
    branches: narrowScope(figureScope(access, "branches.view"), branchId),
    staff: narrowScope(figureScope(access, "hrm.staff.view"), branchId),
    finance: narrowScope(figureScope(access, "reports.finance.view"), branchId),
  };

  const [students, branches, staff, finance] = await Promise.all([
    scopes.students && countStudents(scopes.students),
    scopes.branches && countBranches(scopes.branches),
    scopes.staff && countStaff(scopes.staff),
    scopes.finance && sumFinance(scopes.finance, currency),
  ]);
  return { students, branches, staff, finance };
}

const NONE = sql`false`;
/** WHERE fragment restricting a branch column to the scope. */
function inScope(scope: KpiScope, col: Parameters<typeof inArray>[0]): SQL {
  if (scope === "all") return sql`true`;
  return scope.length ? inArray(col, [...scope]) : NONE;
}

async function countBranches(scope: KpiScope) {
  const [row] = await db
    .select({
      active: sql<number>`count(*) filter (where ${branches.status} = 'ACTIVE')::int`,
      pending: sql<number>`count(*) filter (where ${branches.status} in ('PENDING_APPROVAL', 'APPROVED'))::int`,
    })
    .from(branches)
    .where(inScope(scope, branches.id));
  return { scope, active: row?.active ?? 0, pending: row?.pending ?? 0 };
}

/** Institution: every ACTIVE student. Branches: ACTIVE students with an ACTIVE enrollment there. */
async function countStudents(scope: KpiScope) {
  const [row] =
    scope === "all"
      ? await db.select({ n: sql<number>`count(*)::int` }).from(students).where(eq(students.status, "ACTIVE"))
      : await db
          .select({ n: sql<number>`count(distinct ${studentEnrollments.studentId})::int` })
          .from(studentEnrollments)
          .innerJoin(students, eq(students.id, studentEnrollments.studentId))
          .where(
            and(
              eq(studentEnrollments.status, "ACTIVE"),
              eq(students.status, "ACTIVE"),
              inScope(scope, studentEnrollments.branchId),
            ),
          );
  return { scope, active: row?.n ?? 0 };
}

async function countStaff(scope: KpiScope) {
  const [row] = await db
    .select({
      active: sql<number>`count(*) filter (where ${staff.employmentStatus} = 'ACTIVE')::int`,
      onLeave: sql<number>`count(*) filter (where ${staff.employmentStatus} = 'ON_LEAVE')::int`,
    })
    .from(staff)
    .where(inScope(scope, staff.branchId));
  return { scope, active: row?.active ?? 0, onLeave: row?.onLeave ?? 0 };
}

async function sumFinance(scope: KpiScope, currency: string) {
  const monthStart = sql`date_trunc('month', now())`;

  const [[paid], [owed]] = await Promise.all([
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
          inScope(scope, payments.branchId),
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
          inScope(scope, studentCharges.branchId),
        ),
      ),
  ]);

  return {
    scope,
    currency,
    collectedThisMonth: Number(paid?.total ?? 0),
    paymentsThisMonth: paid?.count ?? 0,
    outstanding: Math.max(0, Number(owed?.total ?? 0)),
  };
}
