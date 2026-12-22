import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, auditLogs } from "@/src/shared/db/schema";
import { authenticate, MAX_FAILED_ATTEMPTS } from "@/src/modules/identity/authenticate";
import { userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
afterAll(fx.cleanup);

const attempt = (identifier: string, password: string, ipAddress: string | null = null) =>
  authenticate({ identifier, password, ipAddress, userAgent: "vitest" });

describe("authenticate (login use case)", () => {
  it("signs in by username or email, case-insensitively, and audits it", async () => {
    const u = await fx.createUser();
    expect(await attempt(u.username.toUpperCase(), u.password)).toEqual({ ok: true, userId: u.id });
    expect(await attempt(u.email!, u.password)).toEqual({ ok: true, userId: u.id });
    const rows = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, u.id), eq(auditLogs.action, "auth.login.succeeded")));
    expect(rows).toHaveLength(2);
  });

  it("gives the same answer for unknown users and wrong passwords", async () => {
    const u = await fx.createUser();
    expect(await attempt("zz_t_nobody_here", "whatever-123", fx.testIp())).toEqual({ ok: false, reason: "invalid" });
    expect(await attempt(u.username, "wrong-password")).toEqual({ ok: false, reason: "invalid" });
  });

  it(`locks the account after ${MAX_FAILED_ATTEMPTS} failures, even for the right password`, async () => {
    const u = await fx.createUser();
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) await attempt(u.username, "wrong-password");
    const [row] = await db.select().from(appUsers).where(eq(appUsers.id, u.id));
    expect(row!.lockedUntil).not.toBeNull();
    expect((await attempt(u.username, u.password)).ok).toBe(false);
  });

  it("resets the failure counter after a successful sign-in", async () => {
    const u = await fx.createUser();
    await attempt(u.username, "wrong-password");
    await attempt(u.username, "wrong-password");
    expect((await attempt(u.username, u.password)).ok).toBe(true);
    const [row] = await db.select().from(appUsers).where(eq(appUsers.id, u.id));
    expect(row!.failedLoginCount).toBe(0);
  });

  it("rejects suspended accounts with the generic answer", async () => {
    const u = await fx.createUser({ status: "SUSPENDED" });
    expect(await attempt(u.username, u.password)).toEqual({ ok: false, reason: "invalid" });
  });

  it("rate limits an IP after 20 failures", async () => {
    const ip = fx.testIp();
    for (let i = 0; i < 20; i++) await attempt(`zz_t_unknown_${i}`, "wrong-password", ip);
    const u = await fx.createUser();
    expect(await attempt(u.username, u.password, ip)).toEqual({ ok: false, reason: "rate_limited" });
    expect((await attempt(u.username, u.password, fx.testIp())).ok).toBe(true);
  });
});
