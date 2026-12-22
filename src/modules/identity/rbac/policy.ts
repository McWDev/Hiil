/**
 * Authorization policy (docs/RBAC_SECURITY.md §1): deny by default.
 * Every protected operation checks identity (session), permission and scope.
 * Pure functions over an `Access` snapshot, so they are cheap and unit-testable.
 */
import { ROLES, type Permission, type RoleScope } from "./catalog";

export type AccessUser = { id: string; username: string; fullName: string; isMainCenter: boolean };

export type AccessRole = { code: string; name: string; scope: RoleScope };

export type Access = {
  user: AccessUser;
  roles: readonly AccessRole[];
  /** Permissions that apply to every branch (INSTITUTION roles of Main Center accounts). */
  institution: ReadonlySet<Permission>;
  /** Permissions that apply only to `branchIds` (BRANCH roles). */
  branch: ReadonlySet<Permission>;
  /**
   * Branches assigned to the user that grant access: ACTIVE or SUSPENDED
   * (suspended branches are read-only; see canOperate). Pending, approved,
   * rejected and archived branches grant nothing.
   */
  branchIds: readonly string[];
};

/** Where a permission applies: every branch, a list of branches, or nowhere ([]). */
export type BranchScope = "all" | readonly string[];

export type GrantRow = { roleCode: string; roleName: string; roleScope: RoleScope; permission: string | null };

/**
 * Builds the access snapshot from role grants and branch assignments.
 * INSTITUTION roles only count for Main Center accounts (defence in depth:
 * Main Center is an explicit account attribute, never implied by a role).
 */
export function buildAccess(
  user: AccessUser,
  grants: readonly GrantRow[],
  branchIds: readonly string[],
): Access {
  const institution = new Set<Permission>();
  const branch = new Set<Permission>();
  const roles = new Map<string, AccessRole>();

  for (const g of grants) {
    if (g.roleScope === "INSTITUTION" && !user.isMainCenter) continue;
    roles.set(g.roleCode, { code: g.roleCode, name: g.roleName, scope: g.roleScope });
    if (!g.permission) continue;
    (g.roleScope === "INSTITUTION" ? institution : branch).add(g.permission as Permission);
  }

  const order = new Map(ROLES.map((r, i) => [r.code, i]));
  const sortedRoles = [...roles.values()].sort(
    (a, b) => (order.get(a.code) ?? 999) - (order.get(b.code) ?? 999) || a.name.localeCompare(b.name),
  );

  return { user, roles: sortedRoles, institution, branch, branchIds: [...new Set(branchIds)] };
}

export function scopeFor(access: Access, permission: Permission): BranchScope {
  if (access.institution.has(permission)) return "all";
  if (access.branch.has(permission)) return access.branchIds;
  return [];
}

/**
 * Has the permission at all (no branch given), or in that specific branch.
 * Pass the branch of the *record* being acted on, as stored in the database,
 * never a branch id taken from the request.
 */
export function can(access: Access, permission: Permission, branchId?: string): boolean {
  const scope = scopeFor(access, permission);
  if (scope === "all") return true;
  return branchId ? scope.includes(branchId) : scope.length > 0;
}

/**
 * For operations that create or change records in a branch: the permission must
 * apply there AND the branch must be ACTIVE (docs/TESTING_QA.md: "Suspended branch
 * users cannot create new operational records"). Pass the branch's status as
 * stored in the database; this applies to institution-wide holders too.
 */
export function canOperate(
  access: Access,
  permission: Permission,
  branchId: string,
  branchStatus: string,
): boolean {
  return branchStatus === "ACTIVE" && can(access, permission, branchId);
}

export function canAny(access: Access, permissions: readonly Permission[]): boolean {
  return permissions.some((p) => can(access, p));
}

/** Has the permission across the whole institution. */
export function canEverywhere(access: Access, permission: Permission): boolean {
  return scopeFor(access, permission) === "all";
}

/** Human label for the account's most senior role. */
export function primaryRoleLabel(access: Access): string {
  const [first, ...rest] = access.roles;
  if (!first) return "No role assigned";
  return rest.length ? `${first.name} +${rest.length}` : first.name;
}
