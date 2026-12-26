import { describe, expect, it } from "vitest";
import type { GradeBand } from "@/src/shared/db/schema";
import { fmtMarks, fmtPercent, gradeFor, parseMark, percentOf, rankBy, scaleProblem, weightedAverage } from "@/src/modules/exams/rules";

const band = (grade: string, minPercent: number, isPass = true): GradeBand => ({ grade, minPercent, remark: null, isPass });
const SCALE = [band("A", 90), band("B", 80), band("C", 70), band("D", 60), band("E", 50), band("F", 0, false)];

describe("grading", () => {
  it("gives the highest grade whose lowest percent is reached", () => {
    expect(gradeFor(95, SCALE)?.grade).toBe("A");
    expect(gradeFor(90, SCALE)?.grade).toBe("A");
    expect(gradeFor(89.99, SCALE)?.grade).toBe("B");
    expect(gradeFor(50, SCALE)?.grade).toBe("E");
    expect(gradeFor(49.9, SCALE)).toMatchObject({ grade: "F", isPass: false });
    expect(gradeFor(0, SCALE)?.grade).toBe("F");
    expect(gradeFor(null, SCALE)).toBeNull();
    // Order of the bands does not matter.
    expect(gradeFor(85, [...SCALE].reverse())?.grade).toBe("B");
  });

  it("checks a scale is usable", () => {
    expect(scaleProblem(SCALE)).toBeNull();
    expect(scaleProblem([band("A", 50)])).toContain("at least two");
    expect(scaleProblem([band("A", 50), band("B", 10)])).toContain("0%");
    expect(scaleProblem([band("A", 50), band("A", 0)])).toContain("twice");
    expect(scaleProblem([band("A", 50), band("B", 50), band("C", 0)])).toContain("start at 50");
    expect(scaleProblem([band("a", 50), band("B", 0)])).toContain("not a valid grade");
    expect(scaleProblem([band("A", 120), band("B", 0)])).toContain("between 0 and 100");
    expect(scaleProblem([band("A+", 95), band("A", 0)])).toBeNull();
  });
});

describe("marks", () => {
  it("accepts numbers up to the maximum with two decimals", () => {
    expect(parseMark("", 100)).toBeNull();
    expect(parseMark("  ", 100)).toBeNull();
    expect(parseMark("75", 100)).toEqual({ value: 75 });
    expect(parseMark("62.5", 100)).toEqual({ value: 62.5 });
    expect(parseMark("62,25", 100)).toEqual({ value: 62.25 });
    expect(parseMark("100", 100)).toEqual({ value: 100 });
    expect(parseMark("100.5", 100)).toEqual({ error: "At most 100." });
    expect(parseMark("-1", 100)).toMatchObject({ error: expect.any(String) });
    expect(parseMark("1.234", 100)).toMatchObject({ error: expect.any(String) });
    expect(parseMark("abc", 100)).toMatchObject({ error: expect.any(String) });
  });

  it("formats marks and percentages", () => {
    expect(fmtMarks(75)).toBe("75");
    expect(fmtMarks(62.5)).toBe("62.5");
    expect(fmtMarks(62.25)).toBe("62.25");
    expect(percentOf(15, 20)).toBe(75);
    expect(fmtPercent(75)).toBe("75%");
    expect(fmtPercent(66.666)).toBe("66.7%");
    expect(fmtPercent(null)).toBe("—");
  });
});

describe("ranking and term results", () => {
  it("ranks highest first and lets equal scores share a rank", () => {
    const rows = [{ n: "a", s: 70 }, { n: "b", s: 90 }, { n: "c", s: 70 }, { n: "d", s: 50 }, { n: "e", s: null }];
    const ranks = rankBy(rows, (r) => r.s);
    expect(rows.map((r) => ranks.get(r) ?? null)).toEqual([2, 1, 2, 4, null]);
  });

  it("weighs exam averages by their weight, ignoring unweighted ones", () => {
    expect(weightedAverage([{ percent: 60, weight: 40 }, { percent: 80, weight: 60 }])).toBe(72);
    expect(weightedAverage([{ percent: 60, weight: null }, { percent: 80, weight: 50 }])).toBe(80);
    expect(weightedAverage([{ percent: 60, weight: null }])).toBeNull();
  });
});
