import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { auditLogs } from "@/src/shared/db/schema";
import { authenticate } from "@/src/modules/identity/authenticate";
import { createSession, validateSessionToken } from "@/src/shared/auth/session";
import { CHANGE_MAX_FAILURES, changeUserPassword } from "@/src/modules/identity/change-password";
import { userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
afterAll(fx.cleanup);

const change = (userId: string, currentPassword: string, newPassword: string) =>
  changeUserPassword({ userId, currentPassword, newPassword, ipAddress: null, userAgent: "vitest" });
const login = (identifier: string, password: string) =>
  authenticate({ identifier, password, ipAddress: null, userAgent: "vitest" });

describe("changeUserPassword", () => {
  it("changes the password, revokes all sessions and audits it", async () => {
    const u = await fx.createUser();
    const s1 = await createSession(u.id);
    const s2 = await createSession(u.id);

    expect(await change(u.id, u.password, "new-river-stone-77")).toEqual({ ok: true });

    expect(await validateSessionToken(s1.token)).toBeNull();
    expect(await validateSessionToken(s2.token)).toBeNull();
    expect((await login(u.username, u.password)).ok).toBe(false);
    expect((await login(u.username, "new-river-stone-77")).ok).toBe(true);
    const audit = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, u.id), eq(auditLogs.action, "auth.password.changed")));
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0]!.metadata)).not.toContain("new-river-stone-77");
  });

  it("requires the correct current password", async () => {
    const u = await fx.createUser();
    expect(await change(u.id, "not-my-password", "new-river-stone-77")).toEqual({
      ok: false,
      reason: "wrong_current",
    });
    expect((await login(u.username, u.password)).ok).toBe(true);
  });

  it("enforces the password policy", async () => {
    const u = await fx.createUser();
    const r = await change(u.id, u.password, `x-${u.username}-x`);
    expect(r).toMatchObject({ ok: false, reason: "weak" });
    expect(await change(u.id, u.password, "short")).toMatchObject({ ok: false, reason: "weak" });
  });

  it("rejects reusing the current password", async () => {
    const u = await fx.createUser();
    expect(await change(u.id, u.password, u.password)).toEqual({ ok: false, reason: "same_as_current" });
  });

  it(`blocks after ${CHANGE_MAX_FAILURES} wrong current passwords`, async () => {
    const u = await fx.createUser();
    for (let i = 0; i < CHANGE_MAX_FAILURES; i++) await change(u.id, "wrong-guess-123", "new-river-stone-77");
    expect(await change(u.id, u.password, "new-river-stone-77")).toEqual({ ok: false, reason: "rate_limited" });
  });

  it("refuses accounts that are not ACTIVE", async () => {
    const u = await fx.createUser({ status: "SUSPENDED" });
    expect(await change(u.id, u.password, "new-river-stone-77")).toEqual({ ok: false, reason: "not_allowed" });
  });
});
