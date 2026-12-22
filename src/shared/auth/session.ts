import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/src/shared/db/client";
import { appUsers, sessions } from "@/src/shared/db/schema";
import { SESSION_COOKIE } from "./cookie";

/**
 * Database-backed sessions (docs/RBAC_SECURITY.md §5).
 *
 * - The cookie holds a 256-bit random token. Only its SHA-256 hash is stored in
 *   the database, so a database leak cannot be replayed as a login.
 * - Sessions slide: each use within the last half of the lifetime extends it.
 * - A session is valid only while the user is ACTIVE; suspending a user
 *   invalidates their sessions on the next request.
 */

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const SESSION_RENEW_THRESHOLD_MS = SESSION_TTL_MS / 2;

const isProd = process.env.NODE_ENV === "production";
export { SESSION_COOKIE };

export type SessionUser = {
  id: string;
  username: string;
  fullName: string;
  isMainCenter: boolean;
};

export type ValidatedSession = {
  sessionId: string;
  expiresAt: Date;
  user: SessionUser;
};

function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a session row and returns the raw token (to be put in the cookie only). */
export async function createSession(
  userId: string,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(sessions).values({
    tokenHash: hashToken(token),
    userId,
    expiresAt,
    ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
    userAgent: meta.userAgent?.slice(0, 512) ?? null,
  });
  return { token, expiresAt };
}

/** Looks up a token; returns null if unknown, expired, revoked or the user is not ACTIVE. */
export async function validateSessionToken(token: string): Promise<ValidatedSession | null> {
  if (!token || token.length > 100) return null;

  // All time comparisons use the database clock (now()), never the JS clock:
  // one authoritative time source, and safe during Next.js prerendering.
  const [row] = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      renewDue: sql<boolean>`${sessions.expiresAt} - now() < ${sql.raw(`interval '${SESSION_RENEW_THRESHOLD_MS} milliseconds'`)}`,
      userId: appUsers.id,
      username: appUsers.username,
      fullName: appUsers.fullName,
      isMainCenter: appUsers.isMainCenter,
      status: appUsers.status,
    })
    .from(sessions)
    .innerJoin(appUsers, eq(sessions.userId, appUsers.id))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, sql`now()`),
      ),
    )
    .limit(1);

  if (!row) return null;

  if (row.status !== "ACTIVE") {
    await revokeSession(row.sessionId);
    return null;
  }

  let expiresAt = row.expiresAt;
  if (row.renewDue) {
    const [renewed] = await db
      .update(sessions)
      .set({
        expiresAt: sql`now() + ${sql.raw(`interval '${SESSION_TTL_MS} milliseconds'`)}`,
        lastSeenAt: sql`now()`,
      })
      .where(eq(sessions.id, row.sessionId))
      .returning({ expiresAt: sessions.expiresAt });
    if (renewed) expiresAt = renewed.expiresAt;
  }

  return {
    sessionId: row.sessionId,
    expiresAt,
    user: {
      id: row.userId,
      username: row.username,
      fullName: row.fullName,
      isMainCenter: row.isMainCenter,
    },
  };
}

export async function revokeSession(sessionId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
}

/** Logs a user out everywhere: on suspension, password change or compromise. */
export async function revokeAllUserSessions(userId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}

/* ---------- Cookie helpers: only callable from Server Actions / Route Handlers ---------- */

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
