import "server-only";
import { and, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  appUsers,
  auditLogs,
  branchChangeRequests,
  branches,
  staff,
  studentEnrollments,
  students,
  userBranchScopes,
  type BranchStatus,
} from "@/src/shared/db/schema";
import { can, canEverywhere, scopeFor, type Access } from "@/src/modules/identity/rbac/policy";
import { availableActions, type BranchAction } from "./lifecycle";

/**
 * Who may see a branch (branches.view): institution-wide holders see all; branch
 * holders see their assigned branches. Requesters always see what they created.
 */
function visibilityFilter(access: Access): SQL {
  const mine = eq(branches.submittedBy, access.user.id);
  const scope = scopeFor(access, "branches.view");
  if (scope === "all") return sql`true`;
  return scope.length ? or(mine, inArray(branches.id, [...scope]))! : mine;
}

export function canViewBranch(access: Access, b: { id: string; submittedBy: string | null }): boolean {
  if (b.submittedBy === access.user.id) return true;
  const scope = scopeFor(access, "branches.view");
  return scope === "all" || scope.includes(b.id);
}

export type BranchListItem = {
  id: string;
  code: string;
  name: string;
  status: BranchStatus;
  address: string | null;
  requestedStartDate: string | null;
  submittedAt: Date;
  submittedByName: string | null;
  people: number;
  /** BR-07: an open change request waits for Main Center. */
  pendingChange: boolean;
};

export async function listBranches(
  access: Access,
  filters: { status?: BranchStatus; q?: string } = {},
): Promise<BranchListItem[]> {
  const q = filters.q?.trim().slice(0, 100);
  const pattern = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return db
    .select({
      id: branches.id,
      code: branches.code,
      name: branches.name,
      status: branches.status,
      address: branches.address,
      requestedStartDate: branches.requestedStartDate,
      submittedAt: branches.submittedAt,
      submittedByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${branches.submittedBy})`,
      people: sql<number>`(select count(*)::int from ${userBranchScopes} s where s.branch_id = "branches"."id")`,
      // Qualified by hand: Drizzle renders ${branches.id} as a bare "id", which a subquery would resolve to its own table.
      pendingChange: sql<boolean>`exists (select 1 from ${branchChangeRequests} c where c.branch_id = "branches"."id" and c.status = 'PENDING')`,
    })
    .from(branches)
    .where(
      and(
        visibilityFilter(access),
        filters.status ? eq(branches.status, filters.status) : undefined,
        pattern ? or(ilike(branches.name, pattern), ilike(branches.code, pattern), ilike(branches.address, pattern)) : undefined,
      ),
    )
    .orderBy(
      // Waiting for a decision first (new branches, activations, change requests), then by name.
      sql`case when ${branches.status} = 'PENDING_APPROVAL' then 0 when ${branches.status} = 'APPROVED' then 1
        when exists (select 1 from ${branchChangeRequests} c where c.branch_id = "branches"."id" and c.status = 'PENDING') then 2 else 3 end`,
      branches.name,
    )
    .limit(500);
}

/** Number of visible branches per status (for the filter tabs). */
export async function countBranchesByStatus(access: Access): Promise<Partial<Record<BranchStatus, number>>> {
  const rows = await db
    .select({ status: branches.status, n: sql<number>`count(*)::int` })
    .from(branches)
    .where(visibilityFilter(access))
    .groupBy(branches.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

export type BranchDetail = {
  branch: typeof branches.$inferSelect & { submittedByName: string | null; decidedByName: string | null };
  counts: { people: number; activeStudents: number; activeStaff: number };
  actions: BranchAction[];
  canEdit: boolean;
  history: { id: string; action: string; occurredAt: Date; actorName: string | null; metadata: unknown }[];
};

/** Can the actor edit the branch's details? Main Center approvers, or the requester while it is pending. */
export function canEditBranch(access: Access, b: { status: BranchStatus; submittedBy: string | null }): boolean {
  if (b.status === "ARCHIVED") return false;
  if (canEverywhere(access, "branches.approve")) return true;
  return b.status === "PENDING_APPROVAL" && b.submittedBy === access.user.id && can(access, "branches.create");
}

export async function getBranchDetail(access: Access, id: string): Promise<BranchDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select({
      branch: branches,
      submittedByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${branches.submittedBy})`,
      decidedByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${branches.decidedBy})`,
    })
    .from(branches)
    .where(eq(branches.id, id))
    .limit(1);
  if (!row || !canViewBranch(access, row.branch)) return null;

  const [[people], [activeStudents], [activeStaff], history] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(userBranchScopes).where(eq(userBranchScopes.branchId, id)),
    db
      .select({ n: sql<number>`count(distinct ${studentEnrollments.studentId})::int` })
      .from(studentEnrollments)
      .innerJoin(students, eq(students.id, studentEnrollments.studentId))
      .where(and(eq(studentEnrollments.branchId, id), eq(studentEnrollments.status, "ACTIVE"), eq(students.status, "ACTIVE"))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(staff)
      .where(and(eq(staff.branchId, id), ne(staff.employmentStatus, "TERMINATED"))),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        occurredAt: auditLogs.occurredAt,
        actorName: sql<string | null>`(select full_name from ${appUsers} a where a.id = ${auditLogs.actorUserId})`,
        metadata: auditLogs.metadata,
      })
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, "branch"), eq(auditLogs.entityId, id)))
      .orderBy(desc(auditLogs.occurredAt))
      .limit(20),
  ]);

  return {
    branch: { ...row.branch, submittedByName: row.submittedByName, decidedByName: row.decidedByName },
    counts: { people: people?.n ?? 0, activeStudents: activeStudents?.n ?? 0, activeStaff: activeStaff?.n ?? 0 },
    actions: availableActions(access, row.branch.status),
    canEdit: canEditBranch(access, row.branch),
    history,
  };
}
