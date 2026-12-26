import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  appUsers,
  branches,
  payments,
  staff,
  studentCharges,
  students,
  userBranchScopes,
  type BranchStatus,
} from "@/src/shared/db/schema";
import { institution } from "@/src/shared/config";
import type { Permission } from "@/src/modules/identity/rbac/catalog";
import { can, canEverywhere, type Access } from "@/src/modules/identity/rbac/policy";
import { CHANGE_FIELD_LABEL, listPendingChanges } from "@/src/modules/branches/change-requests";
import { listPendingTransfers, type TransferRow } from "@/src/modules/students/transfers";

/**
 * Central dashboard (BR-06): per-branch figures and the branch filter.
 * Every figure is checked per branch against the viewer's permissions on the
 * server, so a column is empty where the viewer may not see it (RBAC_SECURITY §4).
 */

/** Branches that are operating: the only ones with figures worth comparing. */
const OPERATING: BranchStatus[] = ["ACTIVE", "SUSPENDED"];

/** Permissions behind the dashboard figures (see reporting/overview.ts). */
export const FIGURE_PERMISSIONS = ["students.view", "hrm.staff.view", "reports.finance.view", "branches.view"] as const satisfies Permission[];

export type BranchOption = { id: string; code: string; name: string; status: BranchStatus };

/**
 * Branches the viewer may narrow the dashboard to: every operating branch when any
 * figure is institution-wide for them, otherwise their own (already operating) branches.
 */
export async function listFilterBranches(access: Access): Promise<BranchOption[]> {
  const everywhere = FIGURE_PERMISSIONS.some((p) => canEverywhere(access, p));
  const inBranches = FIGURE_PERMISSIONS.some((p) => access.branch.has(p));
  if (!everywhere && (!inBranches || access.branchIds.length === 0)) return [];
  return db
    .select({ id: branches.id, code: branches.code, name: branches.name, status: branches.status })
    .from(branches)
    .where(
      and(
        inArray(branches.status, OPERATING),
        everywhere ? undefined : inArray(branches.id, [...access.branchIds]),
      ),
    )
    .orderBy(asc(branches.name))
    .limit(500);
}

/** The ?branch= value if it is one of the viewer's filter options; otherwise null (= all). */
export async function resolveBranchFilter(access: Access, raw: string | string[] | undefined): Promise<BranchOption | null> {
  const id = typeof raw === "string" ? raw : null;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (await listFilterBranches(access)).find((b) => b.id === id) ?? null;
}

export type BranchRow = BranchOption & {
  /** null = the viewer may not see this figure for this branch. */
  activeStudents: number | null;
  activeStaff: number | null;
  onLeave: number | null;
  collectedThisMonth: number | null;
  outstanding: number | null;
  users: number | null;
};

export type BranchBreakdown = { currency: string; rows: BranchRow[] };

/**
 * One row per operating branch the viewer can see (branches.view), optionally only
 * the filtered one. Each figure is computed only for branches where it is allowed.
 */
export async function getBranchBreakdown(access: Access, only: string | null = null): Promise<BranchBreakdown> {
  const currency = institution.currency;
  const options = (await listFilterBranches(access)).filter((b) => can(access, "branches.view", b.id));
  const list = only ? options.filter((b) => b.id === only) : options;
  if (list.length === 0) return { currency, rows: [] };

  const allowed = (p: Permission) => list.filter((b) => can(access, p, b.id)).map((b) => b.id);
  const ids = {
    students: allowed("students.view"),
    staff: allowed("hrm.staff.view"),
    finance: allowed("reports.finance.view"),
    users: allowed("users.view"),
  };
  const monthStart = sql`date_trunc('month', now())`;

  const [studentRows, staffRows, paidRows, owedRows, userRows] = await Promise.all([
    ids.students.length
      ? db
          .select({ branchId: students.branchId, n: sql<number>`count(*)::int` })
          .from(students)
          .where(and(eq(students.status, "ACTIVE"), inArray(students.branchId, ids.students)))
          .groupBy(students.branchId)
      : [],
    ids.staff.length
      ? db
          .select({
            branchId: staff.branchId,
            active: sql<number>`count(*) filter (where ${staff.employmentStatus} = 'ACTIVE')::int`,
            onLeave: sql<number>`count(*) filter (where ${staff.employmentStatus} = 'ON_LEAVE')::int`,
          })
          .from(staff)
          .where(inArray(staff.branchId, ids.staff))
          .groupBy(staff.branchId)
      : [],
    ids.finance.length
      ? db
          .select({ branchId: payments.branchId, total: sql<string>`coalesce(sum(${payments.amount}), 0)::text` })
          .from(payments)
          .where(
            and(
              eq(payments.status, "POSTED"),
              eq(payments.currency, currency),
              sql`${payments.receivedAt} >= ${monthStart}`,
              inArray(payments.branchId, ids.finance),
            ),
          )
          .groupBy(payments.branchId)
      : [],
    ids.finance.length
      ? db
          .select({
            branchId: studentCharges.branchId,
            // Explicit aliases: see reporting/overview.ts (ambiguous "amount" otherwise).
            total: sql<string>`coalesce(sum(greatest(0, "student_charges"."amount" - "student_charges"."discount" - "student_charges"."waived" - coalesce((
              select sum(pa."amount")
              from "payment_allocations" pa
              join "payments" p on p."id" = pa."payment_id"
              where pa."charge_id" = "student_charges"."id" and p."status" = 'POSTED'
            ), 0))), 0)::text`,
          })
          .from(studentCharges)
          .where(
            and(
              inArray(studentCharges.status, ["OPEN", "PARTIAL"]),
              eq(studentCharges.currency, currency),
              inArray(studentCharges.branchId, ids.finance),
            ),
          )
          .groupBy(studentCharges.branchId)
      : [],
    ids.users.length
      ? db
          .select({ branchId: userBranchScopes.branchId, n: sql<number>`count(*)::int` })
          .from(userBranchScopes)
          .innerJoin(appUsers, eq(appUsers.id, userBranchScopes.userId))
          .where(and(inArray(userBranchScopes.branchId, ids.users), eq(appUsers.status, "ACTIVE")))
          .groupBy(userBranchScopes.branchId)
      : [],
  ]);

  const by = <T extends { branchId: string }>(rows: T[]) => new Map(rows.map((r) => [r.branchId, r]));
  const s = by(studentRows), st = by(staffRows), paid = by(paidRows), owed = by(owedRows), u = by(userRows);
  const has = (list: string[], id: string) => list.includes(id);

  return {
    currency,
    rows: list.map((b) => ({
      ...b,
      activeStudents: has(ids.students, b.id) ? (s.get(b.id)?.n ?? 0) : null,
      activeStaff: has(ids.staff, b.id) ? (st.get(b.id)?.active ?? 0) : null,
      onLeave: has(ids.staff, b.id) ? (st.get(b.id)?.onLeave ?? 0) : null,
      collectedThisMonth: has(ids.finance, b.id) ? Number(paid.get(b.id)?.total ?? 0) : null,
      outstanding: has(ids.finance, b.id) ? Math.max(0, Number(owed.get(b.id)?.total ?? 0)) : null,
      users: has(ids.users, b.id) ? (u.get(b.id)?.n ?? 0) : null,
    })),
  };
}

export type QueueItem = {
  key: string;
  kind: "new-branch" | "activation" | "change" | "transfer";
  href: string;
  name: string;
  at: Date;
  byName: string | null;
  /** For change requests: which details would change. */
  fields?: string[];
  /** For transfers: "From → To". */
  route?: string;
};

/**
 * What waits for Main Center: branch requests to decide, approved branches to
 * activate, and change requests (BR-07). Oldest first; null if not an approver.
 */
export async function getApprovalQueue(access: Access, limit = 6): Promise<{ total: number; items: QueueItem[] } | null> {
  const branchApprover = canEverywhere(access, "branches.approve");
  const transfers = await listPendingTransfers(access, limit);
  if (!branchApprover) {
    if (!transfers) return null;
    return { total: transfers.total, items: transfers.items.map(transferItem) };
  }
  const waiting = inArray(branches.status, ["PENDING_APPROVAL", "APPROVED"]);
  const [rows, [count], changes] = await Promise.all([
    db
      .select({
        id: branches.id,
        name: branches.name,
        status: branches.status,
        submittedAt: branches.submittedAt,
        submittedByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${branches.submittedBy})`,
      })
      .from(branches)
      .where(waiting)
      .orderBy(asc(branches.submittedAt))
      .limit(limit),
    db.select({ n: sql<number>`count(*)::int` }).from(branches).where(waiting),
    listPendingChanges(access, limit),
  ]);
  const items: QueueItem[] = [
    ...rows.map((r) => ({
      key: `b-${r.id}`,
      kind: r.status === "APPROVED" ? ("activation" as const) : ("new-branch" as const),
      href: `/branches/${r.id}`,
      name: r.name,
      at: r.submittedAt,
      byName: r.submittedByName,
    })),
    ...(changes?.items ?? []).map((c) => ({
      key: `c-${c.id}`,
      kind: "change" as const,
      href: `/branches/${c.branchId}`,
      name: c.branchName,
      at: c.requestedAt,
      byName: c.requestedByName,
      fields: c.fields.map((f) => CHANGE_FIELD_LABEL[f].toLowerCase()),
    })),
    ...(transfers?.items ?? []).map(transferItem),
  ]
    .sort((x, y) => x.at.getTime() - y.at.getTime())
    .slice(0, limit);
  return { total: (count?.n ?? 0) + (changes?.total ?? 0) + (transfers?.total ?? 0), items };
}

function transferItem(t: TransferRow): QueueItem {
  return {
    key: `t-${t.id}`,
    kind: "transfer",
    href: `/students/${t.studentId}`,
    name: t.studentName,
    at: t.requestedAt,
    byName: t.requestedByName,
    route: `${t.fromBranchName} → ${t.toBranchName}`,
  };
}
