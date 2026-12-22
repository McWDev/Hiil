import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, permissions, rolePermissions, roles, userRoles } from "@/src/shared/db/schema";
import { visibilityFilter } from "@/src/modules/identity/users/queries";
import { PERMISSIONS, ROLES, ROLE_BY_CODE, permissionModule, type Permission } from "./catalog";
import type { Access } from "./policy";

export type RoleOverview = {
  code: string;
  name: string;
  description: string | null;
  scope: "INSTITUTION" | "BRANCH";
  permissions: string[];
  /** Names of the roles its holders may assign. */
  delegates: string[];
  /** Accounts (not deactivated) holding the role that the viewer is allowed to see. */
  memberCount: number;
};

export type PermissionGroup = { key: string; label: string; permissions: { code: string; description: string }[] };

export type RolesOverview = {
  roles: RoleOverview[];
  groups: PermissionGroup[];
  /** Roles whose permissions in the database differ from the catalogue (run `npm run db:seed`). */
  drift: string[];
};

const GROUP_LABELS: Record<string, string> = {
  branches: "Branches",
  students: "Students",
  transfers: "Transfers",
  academics: "Academics",
  attendance: "Attendance",
  exams: "Examinations",
  finance: "Finance",
  hrm: "HR & payroll",
  users: "Users and roles",
  roles: "Users and roles",
  audit: "Users and roles",
  reports: "Reports",
  settings: "Platform",
};

/** Permissions grouped by module, in catalogue order (pure; exported for tests). */
export function groupPermissions(codes: { code: string; description: string }[]): PermissionGroup[] {
  const groups = new Map<string, PermissionGroup>();
  for (const p of codes) {
    const label = GROUP_LABELS[permissionModule(p.code as Permission)] ?? "Other";
    if (!groups.has(label)) groups.set(label, { key: label.toLowerCase().replace(/\W+/g, "-"), label, permissions: [] });
    groups.get(label)!.permissions.push(p);
  }
  return [...groups.values()];
}

/** What each role can do, as stored in the database, with member counts scoped to the viewer. */
export async function getRolesOverview(access: Access): Promise<RolesOverview> {
  const [roleRows, grantRows, permRows, counts] = await Promise.all([
    db.select({ code: roles.code, name: roles.name, description: roles.description, scope: roles.scope }).from(roles),
    db
      .select({ role: roles.code, permission: permissions.code })
      .from(rolePermissions)
      .innerJoin(roles, eq(roles.id, rolePermissions.roleId))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId)),
    db.select({ code: permissions.code, description: permissions.description }).from(permissions),
    db
      .select({ role: roles.code, n: sql<number>`count(distinct ${appUsers.id})::int` })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .innerJoin(appUsers, eq(appUsers.id, userRoles.userId))
      .where(and(ne(appUsers.status, "DISABLED"), visibilityFilter(access)))
      .groupBy(roles.code),
  ]);

  const order = new Map(ROLES.map((r, i) => [r.code, i]));
  const permOrder = new Map(Object.keys(PERMISSIONS).map((p, i) => [p, i]));
  const byRole = new Map<string, string[]>();
  for (const g of grantRows) byRole.set(g.role, [...(byRole.get(g.role) ?? []), g.permission]);

  const overview = roleRows
    .map((r) => ({
      ...r,
      permissions: (byRole.get(r.code) ?? []).sort((a, b) => (permOrder.get(a) ?? 999) - (permOrder.get(b) ?? 999)),
      delegates: (ROLE_BY_CODE.get(r.code)?.delegates ?? []).map((c) => ROLE_BY_CODE.get(c)?.name ?? c),
      memberCount: counts.find((c) => c.role === r.code)?.n ?? 0,
    }))
    .sort((a, b) => (order.get(a.code) ?? 999) - (order.get(b.code) ?? 999) || a.name.localeCompare(b.name));

  const drift = ROLES.filter((def) => {
    const stored = new Set(byRole.get(def.code) ?? []);
    const wanted = new Set(def.permissions);
    return stored.size !== wanted.size || [...wanted].some((p) => !stored.has(p));
  }).map((r) => r.name);

  const perms = permRows.sort((a, b) => (permOrder.get(a.code) ?? 999) - (permOrder.get(b.code) ?? 999));
  return { roles: overview, groups: groupPermissions(perms), drift };
}
