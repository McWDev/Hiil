/**
 * Delegation rules for user administration (docs/RBAC_SECURITY.md §3–4,
 * FUNCTIONAL_REQUIREMENTS §9, WORKFLOWS §8). Pure functions over `Access`.
 *
 * - A role can be granted only if one of the actor's roles lists it in
 *   `delegates`, and the actor holds `roles.assign` where it will apply:
 *   institution roles need an institution-level grant and a Main Center target;
 *   branch roles need the grant in every branch the target is assigned to.
 * - Branches can be assigned only where the actor holds `roles.assign`.
 * - An actor may manage a user only if the user is within the actor's scope
 *   and the actor could grant every role the user already holds (so nobody can
 *   act on a more senior account). Nobody manages their own account here.
 */
import { ROLE_BY_CODE, type Permission } from "./catalog";
import { can, scopeFor, type Access } from "./policy";

export type TargetUser = {
  id: string;
  isMainCenter: boolean;
  roleCodes: readonly string[];
  branchIds: readonly string[];
};

export type ManageDenial = "self" | "out_of_scope" | "more_senior";

export type Decision = { ok: true } | { ok: false; reason: ManageDenial };

/** Can the actor assign this role in `scope` ("institution" or a branch id)? */
function delegatesIn(access: Access, roleCode: string, scope: "institution" | string): boolean {
  return access.roles.some((held) => {
    const def = ROLE_BY_CODE.get(held.code);
    if (!def?.delegates.includes(roleCode)) return false;
    if (held.scope === "INSTITUTION") return true; // institution roles delegate everywhere
    return scope !== "institution" && access.branchIds.includes(scope);
  });
}

export function canGrantRole(
  access: Access,
  roleCode: string,
  target: { isMainCenter: boolean; branchIds: readonly string[] },
): boolean {
  const role = ROLE_BY_CODE.get(roleCode);
  if (!role) return false;
  if (role.scope === "INSTITUTION") {
    return (
      target.isMainCenter && scopeFor(access, "roles.assign") === "all" && delegatesIn(access, roleCode, "institution")
    );
  }
  // A branch role only means something with at least one branch.
  if (target.branchIds.length === 0) return false;
  return target.branchIds.every((b) => can(access, "roles.assign", b) && delegatesIn(access, roleCode, b));
}

export function canAssignBranch(access: Access, branchId: string): boolean {
  return can(access, "roles.assign", branchId);
}

/** Roles the actor could ever assign (for building forms; the server re-checks with the real target). */
export function delegableRoleCodes(access: Access): string[] {
  const codes = new Set<string>();
  for (const held of access.roles) {
    for (const code of ROLE_BY_CODE.get(held.code)?.delegates ?? []) {
      const role = ROLE_BY_CODE.get(code);
      if (!role) continue;
      if (role.scope === "INSTITUTION" && held.scope !== "INSTITUTION") continue;
      codes.add(code);
    }
  }
  if (!can(access, "roles.assign")) return [];
  return [...codes];
}

/** Can the actor create or administer Main Center accounts? */
export function canManageMainCenterAccounts(access: Access): boolean {
  return scopeFor(access, "users.manage") === "all";
}

/**
 * May the actor change this user? `permission` is users.manage for account
 * status changes and roles.assign for role/branch changes.
 */
export function canManageUser(
  access: Access,
  target: TargetUser,
  permission: Extract<Permission, "users.manage" | "roles.assign">,
): Decision {
  if (target.id === access.user.id) return { ok: false, reason: "self" };

  const scope = scopeFor(access, permission);
  if (scope !== "all") {
    if (scope.length === 0 || target.isMainCenter) return { ok: false, reason: "out_of_scope" };
    // Branch administrators only manage accounts that live entirely in their branches.
    if (target.branchIds.length === 0 || !target.branchIds.every((b) => scope.includes(b))) {
      return { ok: false, reason: "out_of_scope" };
    }
  }

  const ceilingOk = target.roleCodes.every((code) => canGrantRole(access, code, target));
  return ceilingOk ? { ok: true } : { ok: false, reason: "more_senior" };
}

export const DENIAL_MESSAGES: Record<ManageDenial, string> = {
  self: "You cannot change your own roles or account status. Ask another administrator.",
  out_of_scope: "This account is outside the branches you administer.",
  more_senior: "This account holds a role you are not allowed to assign, so you cannot change it.",
};
