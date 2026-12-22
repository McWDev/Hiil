import { describe, expect, it } from "vitest";
import { PASSWORD_MAX_LENGTH, passwordPolicyErrors } from "@/src/shared/auth/password-policy";

describe("passwordPolicyErrors", () => {
  it("accepts a long, varied password", () => {
    expect(passwordPolicyErrors("blue-river-stone-42")).toEqual([]);
  });

  it("requires a minimum length", () => {
    expect(passwordPolicyErrors("Short-1")).toContain("Use at least 10 characters.");
  });

  it("caps the length", () => {
    expect(passwordPolicyErrors("ab1-".repeat(40))).toContain(`Use at most ${PASSWORD_MAX_LENGTH} characters.`);
  });

  it("rejects common passwords regardless of case", () => {
    expect(passwordPolicyErrors("Password123")).toContain("This password is too common.");
  });

  it("rejects low-variety passwords", () => {
    expect(passwordPolicyErrors("aaaaaaaaaaaa")).toContain("Use more varied characters.");
    expect(passwordPolicyErrors("abababababab")).toContain("Use more varied characters.");
  });

  it("rejects passwords containing the username", () => {
    expect(passwordPolicyErrors("my-Amina99-pass", { username: "amina99" })).toContain(
      "Do not include your username.",
    );
    expect(passwordPolicyErrors("my-amina99-pass", { username: "ab" })).toEqual([]);
  });
});
