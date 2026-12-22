import { describe, expect, it } from "vitest";
import { ROLE_BY_CODE } from "@/src/modules/identity/rbac/catalog";
import { buildAccess, type GrantRow } from "@/src/modules/identity/rbac/policy";
import {
  canAssignBranch,
  canGrantRole,
  canManageMainCenterAccounts,
  canManageUser,
  delegableRoleCodes,
} from "@/src/modules/identity/rbac/delegation";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

const grants = (...codes: string[]): GrantRow[] =>
  codes.flatMap((code) => {
    const r = ROLE_BY_CODE.get(code)!;
    return r.permissions.map((permission) => ({ roleCode: r.code, roleName: r.name, roleScope: r.scope, permission }));
  });
const actor = (codes: string[], opts: { mc?: boolean; branches?: string[]; id?: string } = {}) =>
  buildAccess({ id: opts.id ?? "actor", username: "a", fullName: "A", isMainCenter: opts.mc ?? false }, grants(...codes), opts.branches ?? []);

const superAdmin = actor(["SUPER_ADMIN"], { mc: true });
const mcAdmin = actor(["MAIN_CENTER_ADMIN"], { mc: true });
const branchAdminA = actor(["BRANCH_ADMIN"], { branches: [A] });
const teacherA = actor(["TEACHER"], { branches: [A] });

const mcTarget = { isMainCenter: true, branchIds: [] as string[] };
const inA = { isMainCenter: false, branchIds: [A] };

describe("canGrantRole (delegation ceiling)", () => {
  it("Super Admin can grant every role to a Main Center account", () => {
    for (const code of ["SUPER_ADMIN", "MAIN_CENTER_ADMIN", "AUDITOR"]) expect(canGrantRole(superAdmin, code, mcTarget)).toBe(true);
    expect(canGrantRole(superAdmin, "CASHIER", { isMainCenter: false, branchIds: [A, B] })).toBe(true);
  });

  it("institution roles need a Main Center account", () => {
    expect(canGrantRole(superAdmin, "AUDITOR", inA)).toBe(false);
  });

  it("Main Center Admin cannot appoint Super Admins or other Main Center Admins", () => {
    expect(canGrantRole(mcAdmin, "SUPER_ADMIN", mcTarget)).toBe(false);
    expect(canGrantRole(mcAdmin, "MAIN_CENTER_ADMIN", mcTarget)).toBe(false);
    expect(canGrantRole(mcAdmin, "AUDITOR", mcTarget)).toBe(true);
    expect(canGrantRole(mcAdmin, "BRANCH_ADMIN", { isMainCenter: false, branchIds: [B] })).toBe(true);
  });

  it("Branch Admin appoints branch staff only, only in their own branch", () => {
    expect(canGrantRole(branchAdminA, "TEACHER", inA)).toBe(true);
    expect(canGrantRole(branchAdminA, "CASHIER", inA)).toBe(true);
    expect(canGrantRole(branchAdminA, "TEACHER", { isMainCenter: false, branchIds: [B] })).toBe(false);
    expect(canGrantRole(branchAdminA, "TEACHER", { isMainCenter: false, branchIds: [A, B] })).toBe(false);
    expect(canGrantRole(branchAdminA, "BRANCH_ADMIN", inA)).toBe(false);
    expect(canGrantRole(branchAdminA, "AUDITOR", mcTarget)).toBe(false);
  });

  it("branch roles need at least one branch", () => {
    expect(canGrantRole(superAdmin, "TEACHER", mcTarget)).toBe(false);
  });

  it("roles without delegation rights grant nothing", () => {
    expect(canGrantRole(teacherA, "TEACHER", inA)).toBe(false);
    expect(delegableRoleCodes(teacherA)).toEqual([]);
  });

  it("unknown roles are never grantable", () => {
    expect(canGrantRole(superAdmin, "GOD_MODE", mcTarget)).toBe(false);
  });
});

describe("delegableRoleCodes and branch assignment", () => {
  it("lists what each administrator may offer", () => {
    expect(new Set(delegableRoleCodes(branchAdminA))).toEqual(
      new Set(["ACADEMIC_MANAGER", "TEACHER", "EXAM_OFFICER", "FINANCE_MANAGER", "CASHIER", "HR_MANAGER"]),
    );
    expect(delegableRoleCodes(mcAdmin)).not.toContain("SUPER_ADMIN");
    expect(delegableRoleCodes(superAdmin)).toContain("SUPER_ADMIN");
  });

  it("an institution role on a non-Main Center account delegates nothing", () => {
    expect(delegableRoleCodes(actor(["SUPER_ADMIN"], { mc: false }))).toEqual([]);
  });

  it("branches can only be assigned where the actor administers", () => {
    expect(canAssignBranch(branchAdminA, A)).toBe(true);
    expect(canAssignBranch(branchAdminA, B)).toBe(false);
    expect(canAssignBranch(mcAdmin, B)).toBe(true);
    expect(canManageMainCenterAccounts(mcAdmin)).toBe(true);
    expect(canManageMainCenterAccounts(branchAdminA)).toBe(false);
  });
});

describe("canManageUser", () => {
  const target = (roleCodes: string[], branchIds: string[], isMainCenter = false) => ({ id: "t", roleCodes, branchIds, isMainCenter });

  it("never lets people change their own account here", () => {
    expect(canManageUser(superAdmin, { ...target([], []), id: "actor" }, "users.manage")).toEqual({ ok: false, reason: "self" });
  });

  it("Branch Admin manages staff of their branch", () => {
    expect(canManageUser(branchAdminA, target(["TEACHER"], [A]), "users.manage")).toEqual({ ok: true });
    expect(canManageUser(branchAdminA, target([], [A]), "roles.assign")).toEqual({ ok: true });
  });

  it("Branch Admin cannot touch accounts outside their branches or Main Center accounts", () => {
    expect(canManageUser(branchAdminA, target(["TEACHER"], [B]), "users.manage")).toMatchObject({ reason: "out_of_scope" });
    expect(canManageUser(branchAdminA, target(["TEACHER"], [A, B]), "users.manage")).toMatchObject({ reason: "out_of_scope" });
    expect(canManageUser(branchAdminA, target([], [], true), "users.manage")).toMatchObject({ reason: "out_of_scope" });
    expect(canManageUser(branchAdminA, target([], []), "users.manage")).toMatchObject({ reason: "out_of_scope" });
  });

  it("nobody acts on a more senior account", () => {
    expect(canManageUser(branchAdminA, target(["BRANCH_ADMIN"], [A]), "users.manage")).toMatchObject({ reason: "more_senior" });
    expect(canManageUser(mcAdmin, target(["SUPER_ADMIN"], [], true), "users.manage")).toMatchObject({ reason: "more_senior" });
    expect(canManageUser(mcAdmin, target(["MAIN_CENTER_ADMIN"], [], true), "roles.assign")).toMatchObject({ reason: "more_senior" });
  });

  it("Super Admin can manage another Super Admin (there is always the actor left)", () => {
    expect(canManageUser(superAdmin, target(["SUPER_ADMIN"], [], true), "users.manage")).toEqual({ ok: true });
  });

  it("roles without users.manage cannot manage anyone", () => {
    expect(canManageUser(teacherA, target([], [A]), "users.manage")).toMatchObject({ reason: "out_of_scope" });
  });
});
