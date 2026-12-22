import { describe, expect, it } from "vitest";
import { niceTicks } from "@/app/(dashboard)/dashboard/_components/chart-scale";

describe("niceTicks", () => {
  it.each([
    [0, [0, 1]],
    [1, [0, 1]],
    [3, [0, 1, 2, 3]],
    [6, [0, 2, 4, 6]],
    [7, [0, 2, 4, 6, 8]],
    [45, [0, 20, 40, 60]],
  ])("max %i → %j", (max, ticks) => {
    expect(niceTicks(max)).toEqual(ticks);
  });

  it("always covers the maximum with integer steps", () => {
    for (let max = 1; max <= 500; max++) {
      const t = niceTicks(max);
      expect(t.at(-1)).toBeGreaterThanOrEqual(max);
      expect(t.every(Number.isInteger)).toBe(true);
      expect(t.length).toBeLessThanOrEqual(7);
    }
  });
});
