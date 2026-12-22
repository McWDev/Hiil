import { describe, expect, it } from "vitest";
import { burnPasswordCheck, hashPassword, verifyPassword } from "@/src/shared/auth/password";

describe("password hashing (Argon2id)", () => {
  it("hashes with argon2id and the configured parameters", async () => {
    const hash = await hashPassword("Correct-Horse-9");
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it("salts every hash", async () => {
    expect(await hashPassword("same-password-1")).not.toBe(await hashPassword("same-password-1"));
  });

  it("verifies the right password and rejects a wrong one", async () => {
    const hash = await hashPassword("Correct-Horse-9");
    expect(await verifyPassword(hash, "Correct-Horse-9")).toBe(true);
    expect(await verifyPassword(hash, "correct-horse-9")).toBe(false);
  });

  it("treats a malformed hash as a failed match", async () => {
    expect(await verifyPassword("not-a-hash", "anything")).toBe(false);
  });

  it("burnPasswordCheck completes without throwing", async () => {
    await expect(burnPasswordCheck("whatever")).resolves.toBeUndefined();
  });
});
