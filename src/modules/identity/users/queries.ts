import "server-only";
import { and, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  appUsers,
  auditLogs,
  branches,
  roles,
  userBranchScopes,
  userInvitations,
  userRoles,
  type UserStatus,
} from "@/src/shared/db/schema";
import { ROLE_BY_CODE, ROLES, type RoleDefinition } from "@/src/modules/identity/rbac/catalog";
import { scopeFor, type Access } from "@/src/modules/identity/rbac/policy";
import {
  canAssignBranch,
  canManageMainCenterAccounts,
  canManageUser,
  delegableRoleCodes,
  type Decision,
  type TargetUser,
} from "@/src/modules/identity/rbac/delegation";

export type { UserStatus };

type Executor = Pick<typeof db, "select">;

/** A user with their role codes and branch ids, as delegation rules need it. */
export type UserRecord = TargetUser & {
  username: string;
  fullName: string;
  email: string | null;
  status: UserStatus;
  hasPassword: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
};

export async function loadUserRecord(id: string, executor: Executor = db): Promise<UserRecord | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [user] = await executor
    .select({
      id: appUsers.id,
      username: appUsers.username,
      fullName: appUsers.fullName,
      email: appUsers.email,
      status: appUsers.status,
      isMainCenter: appUsers.isMainCenter,
      hasPassword: sql<boolean>`${appUsers.passwordHash} is not null`,
      lastLoginAt: appUsers.lastLoginAt,
      createdAt: appUsers.createdAt,
    })
    .from(appUsers)
    .where(eq(appUsers.id, id))
    .limit(1);
  if (!user) return null;
  const [roleRows, branchRows] = await Promise.all([
    executor.select({ code: roles.code }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, id)),
    executor.select({ id: userBranchScopes.branchId }).from(userBranchScopes).where(eq(userBranchScopes.userId, id)),
  ]);
  return { ...user, roleCodes: roleRows.map((r) => r.code), branchIds: branchRows.map((b) => b.id) };
}

/**
 * Who may see an account (users.view): institution-wide holders see everyone;
 * branch holders see accounts assigned to one of their branches. Everyone sees themselves.
 */
export function visibilityFilter(access: Access): SQL {
  const scope = scopeFor(access, "users.view");
  const self = eq(appUsers.id, access.user.id);
  if (scope === "all") return sql`true`;
  if (scope.length === 0) return self;
  return or(
    self,
    sql`exists (select 1 from ${userBranchScopes} where ${userBranchScopes.userId} = ${appUsers.id} and ${inArray(userBranchScopes.branchId, [...scope])})`,
  )!;
}

export function canViewUser(access: Access, target: { id: string; branchIds: readonly string[] }): boolean {
  if (target.id === access.user.id) return true;
  const scope = scopeFor(access, "users.view");
  return scope === "all" || target.branchIds.some((b) => scope.includes(b));
}

export type UserListItem = {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  status: UserStatus;
  isMainCenter: boolean;
  lastLoginAt: Date | null;
  roleNames: string[];
  branchNames: string[];
};

export const USER_LIST_LIMIT = 200;

export async function listUsers(
  access: Access,
  filters: { q?: string; status?: UserStatus } = {},
): Promise<UserListItem[]> {
  const q = filters.q?.trim().slice(0, 100);
  const pattern = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return db
    .select({
      id: appUsers.id,
      username: appUsers.username,
      fullName: appUsers.fullName,
      email: appUsers.email,
      status: appUsers.status,
      isMainCenter: appUsers.isMainCenter,
      lastLoginAt: appUsers.lastLoginAt,
      roleNames: sql<string[]>`coalesce((select array_agg(r.name order by r.name) from ${userRoles} ur
        join ${roles} r on r.id = ur.role_id where ur.user_id = ${appUsers.id}), '{}')`,
      branchNames: sql<string[]>`coalesce((select array_agg(b.name order by b.name) from ${userBranchScopes} s
        join ${branches} b on b.id = s.branch_id where s.user_id = ${appUsers.id}), '{}')`,
    })
    .from(appUsers)
    .where(
      and(
        visibilityFilter(access),
        filters.status ? eq(appUsers.status, filters.status) : undefined,
        pattern
          ? or(ilike(appUsers.fullName, pattern), ilike(appUsers.username, pattern), ilike(appUsers.email, pattern))
          : undefined,
      ),
    )
    .orderBy(appUsers.fullName)
    .limit(USER_LIST_LIMIT);
}

export type BranchOption = { id: string; code: string; name: string; status: string };

/**
 * Branch statuses people can be assigned to: approved (staff are provisioned
 * before activation, docs/WORKFLOWS.md §1), active and suspended.
 */
export const ASSIGNABLE_BRANCH_STATUSES = ["APPROVED", "ACTIVE", "SUSPENDED"] as const;

/** Branches the actor may assign people to. */
export async function listAssignableBranches(access: Access): Promise<BranchOption[]> {
  const rows = await db
    .select({ id: branches.id, code: branches.code, name: branches.name, status: branches.status })
    .from(branches)
    .where(inArray(branches.status, [...ASSIGNABLE_BRANCH_STATUSES]))
    .orderBy(branches.name);
  return rows.filter((b) => canAssignBranch(access, b.id));
}

/** Roles the actor could assign, in catalogue order. */
export function listDelegableRoles(access: Access): RoleDefinition[] {
  const codes = new Set(delegableRoleCodes(access));
  return ROLES.filter((r) => codes.has(r.code));
}

export type UserDetail = {
  user: UserRecord;
  roles: { code: string; name: string; scope: string }[];
  branches: BranchOption[];
  manageAccount: Decision;
  manageAccess: Decision;
  openInvitation: { purpose: "INVITE" | "RESET"; expiresAt: Date } | null;
  activity: { id: string; action: string; occurredAt: Date; actorName: string | null; metadata: unknown }[];
};

/** Everything the user page needs, or null if the actor may not see this account. */
export async function getUserDetail(access: Access, id: string): Promise<UserDetail | null> {
  const user = await loadUserRecord(id);
  if (!user || !canViewUser(access, user)) return null;

  const actor = sql`(select full_name from ${appUsers} a where a.id = ${auditLogs.actorUserId})`;
  const [branchRows, [invite], activity] = await Promise.all([
    user.branchIds.length
      ? db
          .select({ id: branches.id, code: branches.code, name: branches.name, status: branches.status })
          .from(branches)
          .where(inArray(branches.id, user.branchIds))
          .orderBy(branches.name)
      : Promise.resolve([]),
    db
      .select({ purpose: userInvitations.purpose, expiresAt: userInvitations.expiresAt })
      .from(userInvitations)
      .where(
        and(
          eq(userInvitations.userId, id),
          isNull(userInvitations.usedAt),
          isNull(userInvitations.revokedAt),
          sql`${userInvitations.expiresAt} > now()`,
        ),
      )
      .orderBy(desc(userInvitations.createdAt))
      .limit(1),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        occurredAt: auditLogs.occurredAt,
        actorName: sql<string | null>`${actor}`,
        metadata: auditLogs.metadata,
      })
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, "app_user"), eq(auditLogs.entityId, id)))
      .orderBy(desc(auditLogs.occurredAt))
      .limit(12),
  ]);

  return {
    user,
    roles: user.roleCodes.map((code) => {
      const def = ROLE_BY_CODE.get(code);
      return { code, name: def?.name ?? code, scope: def?.scope ?? "BRANCH" };
    }),
    branches: branchRows,
    manageAccount: canManageUser(access, user, "users.manage"),
    manageAccess: canManageUser(access, user, "roles.assign"),
    openInvitation: invite ?? null,
    activity,
  };
}

export { canManageMainCenterAccounts };
