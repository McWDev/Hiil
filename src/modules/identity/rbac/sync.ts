import "server-only";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { permissions, rolePermissions, roles, userRoles } from "@/src/shared/db/schema";
import { ALL_PERMISSIONS, PERMISSIONS, ROLES } from "./catalog";

export type SyncSummary = {
  permissions: number;
  roles: number;
  grantsAdded: number;
  grantsRemoved: number;
  removedPermissions: string[];
  /** System roles no longer in the catalogue but still assigned to users (left in place). */
  orphanRoles: string[];
};

/**
 * Makes the database match rbac/catalog.ts. Idempotent and transactional:
 * upserts permissions and built-in roles, and sets each built-in role's
 * permissions to exactly the catalogue's list.
 */
export async function syncRbacCatalog(): Promise<SyncSummary> {
  return db.transaction(async (tx) => {
    // 1. Permissions: upsert, then drop codes no longer in the catalogue.
    await tx
      .insert(permissions)
      .values(ALL_PERMISSIONS.map((code) => ({ code, description: PERMISSIONS[code] })))
      .onConflictDoUpdate({ target: permissions.code, set: { description: sql`excluded.description` } });
    const removed = await tx
      .delete(permissions)
      .where(notInArray(permissions.code, ALL_PERMISSIONS))
      .returning({ code: permissions.code });

    // 2. Built-in roles.
    await tx
      .insert(roles)
      .values(ROLES.map((r) => ({ code: r.code, name: r.name, description: r.description, scope: r.scope, isSystem: true })))
      .onConflictDoUpdate({
        target: roles.code,
        set: {
          name: sql`excluded.name`,
          description: sql`excluded.description`,
          scope: sql`excluded.scope`,
          isSystem: true,
          updatedAt: sql`now()`,
        },
      });

    const roleRows = await tx.select({ id: roles.id, code: roles.code }).from(roles);
    const permRows = await tx.select({ id: permissions.id, code: permissions.code }).from(permissions);
    const roleId = new Map(roleRows.map((r) => [r.code, r.id]));
    const permId = new Map(permRows.map((p) => [p.code, p.id]));

    // 3. Each built-in role gets exactly its catalogue permissions.
    let grantsAdded = 0;
    let grantsRemoved = 0;
    for (const role of ROLES) {
      const rid = roleId.get(role.code)!;
      const wanted = [...new Set(role.permissions)].map((p) => permId.get(p)!);
      const del = await tx
        .delete(rolePermissions)
        .where(and(eq(rolePermissions.roleId, rid), notInArray(rolePermissions.permissionId, wanted)))
        .returning();
      grantsRemoved += del.length;
      const ins = await tx
        .insert(rolePermissions)
        .values(wanted.map((permissionId) => ({ roleId: rid, permissionId })))
        .onConflictDoNothing()
        .returning();
      grantsAdded += ins.length;
    }

    // 4. Built-in roles that left the catalogue: delete if unused, else report.
    const catalogueCodes = ROLES.map((r) => r.code);
    const stale = await tx
      .select({ id: roles.id, code: roles.code })
      .from(roles)
      .where(and(eq(roles.isSystem, true), notInArray(roles.code, catalogueCodes)));
    const orphanRoles: string[] = [];
    if (stale.length) {
      const used = await tx
        .selectDistinct({ roleId: userRoles.roleId })
        .from(userRoles)
        .where(inArray(userRoles.roleId, stale.map((s) => s.id)));
      const usedIds = new Set(used.map((u) => u.roleId));
      const unused = stale.filter((s) => !usedIds.has(s.id));
      if (unused.length) await tx.delete(roles).where(inArray(roles.id, unused.map((s) => s.id)));
      orphanRoles.push(...stale.filter((s) => usedIds.has(s.id)).map((s) => s.code));
    }

    return {
      permissions: ALL_PERMISSIONS.length,
      roles: ROLES.length,
      grantsAdded,
      grantsRemoved,
      removedPermissions: removed.map((r) => r.code),
      orphanRoles,
    };
  });
}
