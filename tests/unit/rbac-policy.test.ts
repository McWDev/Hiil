import { describe, expect, it } from "vitest";
import { ROLE_BY_CODE } from "@/src/modules/identity/rbac/catalog";
import {
  buildAccess,
  can,
  canAny,
  canEverywhere,
  primaryRoleLabel,
  scopeFor,
  type AccessUser,
  type GrantRow,
} from "@/src/modules/identity/rbac/policy";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

const user = (isMainCenter = false): AccessUser => ({ id: "u1", username: "u1", fullName: "U One", isMainCenter });
const grants = (...codes: string[]): GrantRow[] =>
  codes.flatMap((code) => {
    const r = ROLE_BY_CODE.get(code)!;
    return r.permissions.map((permission) => ({ roleCode: r.code, roleName: r.name, roleScope: r.scope, permission }));
  });

describe("authorization policy", () => {
  it("denies everything by default", () => {
    const a = buildAccess(user(), [], [A]);
    expect(can(a, "students.view")).toBe(false);
    expect(can(a, "students.view", A)).toBe(false);
    expect(primaryRoleLabel(a)).toBe("No role assigned");
  });

  it("limits branch roles to the assigned branches", () => {
    const a = buildAccess(user(), grants("CASHIER"), [A]);
    expect(can(a, "finance.payments.record", A)).toBe(true);
    expect(can(a, "finance.payments.record", B)).toBe(false);
    expect(can(a, "finance.payments.reverse", A)).toBe(false);
    expect(scopeFor(a, "students.view")).toEqual([A]);
    expect(canEverywhere(a, "students.view")).toBe(false);
  });

  it("a branch role with no branch assigned grants nothing", () => {
    const a = buildAccess(user(), grants("BRANCH_ADMIN"), []);
    expect(can(a, "students.view")).toBe(false);
    expect(scopeFor(a, "students.view")).toEqual([]);
  });

  it("institution roles apply to every branch for Main Center accounts", () => {
    const a = buildAccess(user(true), grants("MAIN_CENTER_ADMIN"), []);
    expect(scopeFor(a, "branches.approve")).toBe("all");
    expect(can(a, "branches.approve", B)).toBe(true);
    expect(canEverywhere(a, "audit.view")).toBe(true);
  });

  it("ignores institution roles on accounts that are not Main Center", () => {
    const a = buildAccess(user(false), grants("SUPER_ADMIN"), [A]);
    expect(can(a, "branches.approve")).toBe(false);
    expect(a.roles).toEqual([]);
  });

  it("combines roles: institution read access plus branch duties", () => {
    const a = buildAccess(user(true), grants("AUDITOR", "CASHIER"), [A]);
    expect(scopeFor(a, "students.view")).toBe("all");
    expect(scopeFor(a, "finance.payments.record")).toEqual([A]);
    expect(canAny(a, ["settings.manage", "finance.payments.record"])).toBe(true);
    expect(primaryRoleLabel(a)).toBe("Auditor +1");
  });

  it("orders roles by seniority for the label", () => {
    const a = buildAccess(user(true), grants("CASHIER", "SUPER_ADMIN"), [A]);
    expect(a.roles.map((r) => r.code)).toEqual(["SUPER_ADMIN", "CASHIER"]);
  });
});
