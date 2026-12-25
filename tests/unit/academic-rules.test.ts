import { describe, expect, it } from "vitest";
import { ROLE_BY_CODE } from "@/src/modules/identity/rbac/catalog";
import { buildAccess, type AccessUser, type GrantRow } from "@/src/modules/identity/rbac/policy";
import {
  COURSE_CODE_PATTERN,
  canManageCalendar,
  canManageClasses,
  rangeWithin,
  rangesOverlap,
} from "@/src/modules/academics/rules";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const user = (isMainCenter = false): AccessUser => ({ id: "u", username: "u", fullName: "U", isMainCenter });
const grants = (...codes: string[]): GrantRow[] =>
  codes.flatMap((code) => {
    const r = ROLE_BY_CODE.get(code)!;
    return r.permissions.map((permission) => ({ roleCode: r.code, roleName: r.name, roleScope: r.scope, permission }));
  });

describe("date ranges", () => {
  const term = { startsOn: "2026-09-01", endsOn: "2026-12-20" };
  it("detects overlaps, including touching days", () => {
    expect(rangesOverlap(term, { startsOn: "2026-12-20", endsOn: "2027-03-01" })).toBe(true);
    expect(rangesOverlap(term, { startsOn: "2026-12-21", endsOn: "2027-03-01" })).toBe(false);
    expect(rangesOverlap(term, { startsOn: "2026-10-01", endsOn: "2026-10-02" })).toBe(true);
  });
  it("checks containment", () => {
    expect(rangeWithin(term, { startsOn: "2026-09-01", endsOn: "2027-06-30" })).toBe(true);
    expect(rangeWithin(term, { startsOn: "2026-09-02", endsOn: "2027-06-30" })).toBe(false);
  });
});

describe("who manages academics", () => {
  const mca = buildAccess(user(true), grants("MAIN_CENTER_ADMIN"), []);
  const am = buildAccess(user(), grants("ACADEMIC_MANAGER"), [A]);
  const ba = buildAccess(user(), grants("BRANCH_ADMIN"), [A]);

  it("the calendar is Main Center's only", () => {
    expect(canManageCalendar(mca)).toBe(true);
    expect(canManageCalendar(am)).toBe(false);
    expect(canManageCalendar(ba)).toBe(false);
  });

  it("classes: the branch's Academic Manager or Main Center, in active branches", () => {
    expect(canManageClasses(am, { id: A, status: "ACTIVE" })).toBe(true);
    expect(canManageClasses(am, { id: B, status: "ACTIVE" })).toBe(false);
    expect(canManageClasses(am, { id: A, status: "SUSPENDED" })).toBe(false);
    expect(canManageClasses(ba, { id: A, status: "ACTIVE" })).toBe(false); // Branch Admin only views
    expect(canManageClasses(mca, { id: B, status: "ACTIVE" })).toBe(true);
  });
});

describe("course codes", () => {
  it.each(["MATH", "ENG-101", "A1"])("accepts %s", (c) => expect(COURSE_CODE_PATTERN.test(c)).toBe(true));
  it.each(["m", "math", "-MATH", "MATH-", "MA TH"])("rejects %s", (c) => expect(COURSE_CODE_PATTERN.test(c)).toBe(false));
});
