import { describe, expect, it } from "vitest";
import { narrowScope } from "@/src/modules/reporting/scope";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

describe("narrowScope (dashboard branch filter)", () => {
  it("keeps the scope when no branch is selected", () => {
    expect(narrowScope("all", null)).toBe("all");
    expect(narrowScope([A], null)).toEqual([A]);
    expect(narrowScope(null, A)).toBeNull();
  });
  it("narrows institution-wide figures to the branch", () => expect(narrowScope("all", A)).toEqual([A]));
  it("keeps an assigned branch", () => expect(narrowScope([A, B], B)).toEqual([B]));
  it("never widens to a branch outside the scope", () => expect(narrowScope([A], B)).toEqual([]));
});
