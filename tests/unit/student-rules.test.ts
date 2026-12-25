import { describe, expect, it } from "vitest";
import { studentStatuses } from "@/src/shared/db/schema";
import {
  STATUS_CHANGES,
  STUDENT_NUMBER_PATTERN,
  canChangeStatus,
  matchKey,
  studentName,
} from "@/src/modules/students/rules";

describe("student status rules (ST-04, ST-07)", () => {
  it("never lets a branch set or leave TRANSFERRED", () => {
    for (const s of studentStatuses) expect(STATUS_CHANGES[s]).not.toContain("TRANSFERRED");
    expect(STATUS_CHANGES.TRANSFERRED).toEqual([]);
  });

  it("treats graduation as final", () => expect(STATUS_CHANGES.GRADUATED).toEqual([]));

  it("allows re-admitting a withdrawn student", () => expect(canChangeStatus("WITHDRAWN", "ACTIVE")).toBe(true));

  it("does not allow no-op changes", () => {
    for (const s of studentStatuses) expect(canChangeStatus(s, s)).toBe(false);
  });

  it("only uses statuses the database accepts", () => {
    for (const [from, tos] of Object.entries(STATUS_CHANGES)) {
      expect(studentStatuses).toContain(from);
      for (const t of tos) expect(studentStatuses).toContain(t);
    }
  });
});

describe("student helpers", () => {
  it("formats the full name without empty parts", () => {
    expect(studentName({ firstName: "Amina", middleName: null, lastName: "Hassan" })).toBe("Amina Hassan");
    expect(studentName({ firstName: "Amina", middleName: "Ali", lastName: "Hassan" })).toBe("Amina Ali Hassan");
  });

  it("normalises names for duplicate matching", () => expect(matchKey("  Amina   ALI ")).toBe("amina ali"));

  it.each(["2026-00001", "2027-123456"])("accepts student number %s", (n) => expect(STUDENT_NUMBER_PATTERN.test(n)).toBe(true));
  it.each(["26-00001", "2026-001", "S2026-00001"])("rejects student number %s", (n) => expect(STUDENT_NUMBER_PATTERN.test(n)).toBe(false));
});
