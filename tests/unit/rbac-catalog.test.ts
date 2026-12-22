import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, PERMISSIONS, ROLE_BY_CODE, ROLES, type Permission } from "@/src/modules/identity/rbac/catalog";

const perms = (code: string) => new Set<Permission>(ROLE_BY_CODE.get(code)!.permissions);
const holders = (p: Permission) => ROLES.filter((r) => r.permissions.includes(p)).map((r) => r.code);

describe("roles and permissions catalogue", () => {
  it("has the 10 staff roles from docs/RBAC_SECURITY.md §2", () => {
    expect(ROLES.map((r) => r.code)).toEqual([
      "SUPER_ADMIN",
      "MAIN_CENTER_ADMIN",
      "AUDITOR",
      "BRANCH_ADMIN",
      "ACADEMIC_MANAGER",
      "TEACHER",
      "EXAM_OFFICER",
      "FINANCE_MANAGER",
      "CASHIER",
      "HR_MANAGER",
    ]);
  });

  it("uses only known permission codes, without duplicates", () => {
    for (const role of ROLES) {
      for (const p of role.permissions) expect(PERMISSIONS, `${role.code}: ${p}`).toHaveProperty([p]);
      expect(new Set(role.permissions).size, role.code).toBe(role.permissions.length);
    }
  });

  it("follows the module.action naming convention", () => {
    for (const p of ALL_PERMISSIONS) expect(p).toMatch(/^[a-z]+(\.[a-z]+)+$/);
  });

  it("includes every permission named in the API catalogue", () => {
    for (const p of ["branches.approve", "students.transfer.request", "transfers.reject", "reports.finance.view", "users.manage"]) {
      expect(ALL_PERMISSIONS).toContain(p);
    }
  });

  it("gives Super Admin everything and keeps platform settings to Super Admin only", () => {
    expect(perms("SUPER_ADMIN").size).toBe(ALL_PERMISSIONS.length);
    expect(holders("settings.manage")).toEqual(["SUPER_ADMIN"]);
  });

  it("keeps branch approval with institution roles only", () => {
    for (const code of holders("branches.approve")) expect(ROLE_BY_CODE.get(code)!.scope).toBe("INSTITUTION");
    for (const code of holders("transfers.approve")) expect(ROLE_BY_CODE.get(code)!.scope).toBe("INSTITUTION");
    expect(perms("BRANCH_ADMIN").has("branches.approve")).toBe(false);
  });

  it("separates duties: a Cashier records payments but cannot reverse them", () => {
    expect(perms("CASHIER").has("finance.payments.record")).toBe(true);
    expect(perms("CASHIER").has("finance.payments.reverse")).toBe(false);
  });

  it("separates payroll preparation from approval", () => {
    for (const code of holders("hrm.payroll.prepare").filter((c) => c !== "SUPER_ADMIN")) {
      expect(perms(code).has("hrm.payroll.approve"), code).toBe(false);
    }
  });

  it("keeps the Auditor read-only", () => {
    for (const p of perms("AUDITOR")) expect(p).toMatch(/\.(view|report|export)$/);
  });

  it("does not give Main Center Admins platform settings", () => {
    expect(perms("MAIN_CENTER_ADMIN").has("settings.manage")).toBe(false);
  });
});
