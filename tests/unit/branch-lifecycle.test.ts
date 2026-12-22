import { describe, expect, it } from "vitest";
import { ROLE_BY_CODE } from "@/src/modules/identity/rbac/catalog";
import { buildAccess, canOperate, type AccessUser, type GrantRow } from "@/src/modules/identity/rbac/policy";
import {
  availableActions,
  BRANCH_CODE_PATTERN,
  canTransition,
  TRANSITIONS,
} from "@/src/modules/branches/lifecycle";
import { branchStatuses } from "@/src/shared/db/schema";

const A = "00000000-0000-4000-8000-00000000000a";
const user = (isMainCenter = false): AccessUser => ({ id: "u1", username: "u1", fullName: "U One", isMainCenter });
const grants = (...codes: string[]): GrantRow[] =>
  codes.flatMap((code) => {
    const r = ROLE_BY_CODE.get(code)!;
    return r.permissions.map((permission) => ({ roleCode: r.code, roleName: r.name, roleScope: r.scope, permission }));
  });

const mca = buildAccess(user(true), grants("MAIN_CENTER_ADMIN"), []);
const branchAdmin = buildAccess(user(), grants("BRANCH_ADMIN"), [A]);
const auditor = buildAccess(user(true), grants("AUDITOR"), []);

describe("branch lifecycle", () => {
  it("follows the documented state machine", () => {
    expect(availableActions(mca, "PENDING_APPROVAL")).toEqual(["approve", "reject"]);
    expect(availableActions(mca, "APPROVED")).toEqual(["activate", "archive"]);
    expect(availableActions(mca, "ACTIVE")).toEqual(["suspend", "archive"]);
    expect(availableActions(mca, "SUSPENDED")).toEqual(["reactivate", "archive"]);
    expect(availableActions(mca, "REJECTED")).toEqual(["archive"]);
    expect(availableActions(mca, "ARCHIVED")).toEqual([]);
  });

  it("never skips activation: pending cannot go straight to active", () => {
    for (const t of Object.values(TRANSITIONS)) {
      if (t.to === "ACTIVE") expect(t.from).not.toContain("PENDING_APPROVAL");
    }
  });

  it("archived is final", () => {
    for (const t of Object.values(TRANSITIONS)) expect(t.from).not.toContain("ARCHIVED");
  });

  it("only uses statuses the database accepts", () => {
    for (const t of Object.values(TRANSITIONS)) {
      expect(branchStatuses).toContain(t.to);
      for (const f of t.from) expect(branchStatuses).toContain(f);
    }
  });

  it("requires a reason for reject, suspend and archive (BR-05)", () => {
    const needReason = Object.entries(TRANSITIONS).filter(([, t]) => t.reasonRequired).map(([a]) => a);
    expect(needReason.sort()).toEqual(["archive", "reject", "suspend"]);
  });

  it("decisions are Main Center acts: a Branch Admin cannot make them", () => {
    for (const s of branchStatuses) expect(availableActions(branchAdmin, s)).toEqual([]);
    expect(canTransition(branchAdmin, "approve", "PENDING_APPROVAL")).toBe(false);
  });

  it("a view-only role cannot change status", () => {
    for (const s of branchStatuses) expect(availableActions(auditor, s)).toEqual([]);
  });

  it("institution roles only count on Main Center accounts", () => {
    const notMain = buildAccess(user(false), grants("MAIN_CENTER_ADMIN"), []);
    expect(canTransition(notMain, "approve", "PENDING_APPROVAL")).toBe(false);
  });
});

describe("canOperate", () => {
  it("allows work only in an active branch", () => {
    expect(canOperate(branchAdmin, "students.create", A, "ACTIVE")).toBe(true);
    for (const s of branchStatuses.filter((s) => s !== "ACTIVE")) {
      expect(canOperate(branchAdmin, "students.create", A, s)).toBe(false);
    }
  });

  it("still needs the permission", () => {
    expect(canOperate(branchAdmin, "branches.approve", A, "ACTIVE")).toBe(false);
  });
});

describe("branch code pattern", () => {
  it.each(["HGA-01", "AB", "MAIN", "B2-NORTH-3"])("accepts %s", (c) => expect(BRANCH_CODE_PATTERN.test(c)).toBe(true));
  it.each(["A", "-AB", "AB-", "hga-01", "HG A", "HG_A", "A".repeat(31)])("rejects %s", (c) =>
    expect(BRANCH_CODE_PATTERN.test(c)).toBe(false),
  );
});
