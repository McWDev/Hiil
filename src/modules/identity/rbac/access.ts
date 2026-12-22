import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { forbidden } from "next/navigation";
import { db } from "@/src/shared/db/client";
import { branches, permissions, rolePermissions, roles, userBranchScopes, userRoles } from "@/src/shared/db/schema";
import { getCurrentSession, requireSession } from "@/src/shared/auth/dal";
import { recordAudit } from "@/src/shared/audit/audit";
import type { Permission } from "./catalog";
import { buildAccess, can, type Access, type AccessUser } from "./policy";

/** Loads a user's roles, permissions and branch assignments from the database. */
export async function loadAccess(user: AccessUser): Promise<Access> {
  const [grants, scopes] = await Promise.all([
    db
      .select({
        roleCode: roles.code,
        roleName: roles.name,
        roleScope: roles.scope,
        permission: permissions.code,
      })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .leftJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(userRoles.userId, user.id)),
    db
      .select({ branchId: userBranchScopes.branchId, status: branches.status })
      .from(userBranchScopes)
      .innerJoin(branches, eq(branches.id, userBranchScopes.branchId))
      .where(eq(userBranchScopes.userId, user.id)),
  ]);
  // Pending, approved-but-not-active, rejected and archived branches grant nothing.
  const usable = scopes.filter((s) => s.status === "ACTIVE" || s.status === "SUSPENDED");
  return buildAccess(user, grants, usable.map((s) => s.branchId));
}

/** Access of the signed-in user, or null. Loaded once per request. */
export const getAccess = cache(async (): Promise<Access | null> => {
  const session = await getCurrentSession();
  return session ? loadAccess(session.user) : null;
});

/** Access of the signed-in user; redirects to /login when signed out. */
export async function requireAccess(): Promise<Access> {
  await requireSession();
  return (await getAccess())!;
}

/**
 * The guard for pages and Server Actions: signed in AND holds the permission
 * (in `branchId`, when given). Otherwise the attempt is audited and the
 * request ends with the 403 page.
 */
export async function requirePermission(permission: Permission, branchId?: string): Promise<Access> {
  const access = await requireAccess();
  if (!can(access, permission, branchId)) {
    await recordAudit({
      action: "auth.access.denied",
      entityType: "permission",
      actorUserId: access.user.id,
      branchId: null,
      metadata: { permission, branchId: branchId ?? null },
    });
    forbidden();
  }
  return access;
}
