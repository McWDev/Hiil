import { afterAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, sessions } from "@/src/shared/db/schema";
import {
  createSession,
  revokeAllUserSessions,
  revokeSession,
  validateSessionToken,
} from "@/src/shared/auth/session";
import { userFixtures } from "../support/db-fixtures";

const fx = userFixtures();
afterAll(fx.cleanup);

describe("database sessions", () => {
  it("stores only a SHA-256 hash of the token", async () => {
    const u = await fx.createUser();
    const { token } = await createSession(u.id);
    const [row] = await db.select().from(sessions).where(eq(sessions.userId, u.id));
    expect(row!.tokenHash).toHaveLength(64);
    expect(row!.tokenHash).not.toContain(token);
  });

  it("validates a good token and rejects tampered or empty ones", async () => {
    const u = await fx.createUser();
    const { token } = await createSession(u.id);
    expect((await validateSessionToken(token))?.user.username).toBe(u.username);
    expect(await validateSessionToken(token + "x")).toBeNull();
    expect(await validateSessionToken("")).toBeNull();
  });

  it("rejects revoked and expired sessions", async () => {
    const u = await fx.createUser();
    const a = await createSession(u.id);
    const v = await validateSessionToken(a.token);
    await revokeSession(v!.sessionId);
    expect(await validateSessionToken(a.token)).toBeNull();

    const b = await createSession(u.id);
    await db.update(sessions).set({ expiresAt: sql`now() - interval '1 minute'` }).where(eq(sessions.userId, u.id));
    expect(await validateSessionToken(b.token)).toBeNull();
  });

  it("renews a session that is past half its lifetime", async () => {
    const u = await fx.createUser();
    const { token } = await createSession(u.id);
    await db.update(sessions).set({ expiresAt: sql`now() + interval '1 hour'` }).where(eq(sessions.userId, u.id));
    const v = await validateSessionToken(token);
    expect(v!.expiresAt.getTime() - Date.now()).toBeGreaterThan(11 * 60 * 60 * 1000);
  });

  it("revokes sessions of users who are no longer ACTIVE", async () => {
    const u = await fx.createUser();
    const { token } = await createSession(u.id);
    await db.update(appUsers).set({ status: "SUSPENDED" }).where(eq(appUsers.id, u.id));
    expect(await validateSessionToken(token)).toBeNull();
  });

  it("revokeAllUserSessions signs the user out everywhere", async () => {
    const u = await fx.createUser();
    const a = await createSession(u.id);
    const b = await createSession(u.id);
    await revokeAllUserSessions(u.id);
    expect(await validateSessionToken(a.token)).toBeNull();
    expect(await validateSessionToken(b.token)).toBeNull();
  });
});
