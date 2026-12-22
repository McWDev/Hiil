import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, auditLogs } from "@/src/shared/db/schema";
import { burnPasswordCheck, verifyPassword } from "@/src/shared/auth/password";
import { recordAudit } from "@/src/shared/audit/audit";

/**
 * Login use case (docs/RBAC_SECURITY.md §5):
 * - one generic failure message, so attackers cannot learn which usernames exist;
 * - per-account lockout after MAX_FAILED_ATTEMPTS for LOCKOUT_MINUTES;
 * - per-IP rate limit across all accounts;
 * - every success and failure is written to the audit log.
 */
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_MINUTES = 15;
const IP_WINDOW_MINUTES = 15;
const IP_MAX_FAILURES = 20;

export type AuthenticateInput = {
  identifier: string; // username or email
  password: string;
  ipAddress: string | null;
  userAgent: string | null;
};

export type AuthenticateResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "invalid" | "rate_limited" };

export async function authenticate(input: AuthenticateInput): Promise<AuthenticateResult> {
  const identifier = input.identifier.trim().toLowerCase();
  const meta = { ip: input.ipAddress, userAgent: input.userAgent?.slice(0, 200) ?? null };

  if (input.ipAddress && (await ipFailureCount(input.ipAddress)) >= IP_MAX_FAILURES) {
    await recordAudit({
      action: "auth.login.rate_limited",
      entityType: "app_user",
      metadata: { ...meta, identifier },
    });
    return { ok: false, reason: "rate_limited" };
  }

  const byEmail = identifier.includes("@");
  const [user] = await db
    .select({
      id: appUsers.id,
      passwordHash: appUsers.passwordHash,
      status: appUsers.status,
      lockedUntil: appUsers.lockedUntil,
    })
    .from(appUsers)
    .where(byEmail ? eq(appUsers.email, identifier) : eq(appUsers.username, identifier))
    .limit(1);

  // Unknown user: still spend the same time hashing, then fail generically.
  if (!user || !user.passwordHash) {
    await burnPasswordCheck(input.password);
    await recordAudit({
      action: "auth.login.failed",
      entityType: "app_user",
      entityId: user?.id ?? null,
      metadata: { ...meta, identifier, reason: user ? "no_password_set" : "unknown_user" },
    });
    return { ok: false, reason: "invalid" };
  }

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil > now) {
    await burnPasswordCheck(input.password);
    await recordAudit({
      action: "auth.login.failed",
      entityType: "app_user",
      entityId: user.id,
      metadata: { ...meta, reason: "locked" },
    });
    return { ok: false, reason: "invalid" };
  }

  const passwordOk = await verifyPassword(user.passwordHash, input.password);

  if (!passwordOk) {
    // Atomic increment; lock once the threshold is reached.
    await db
      .update(appUsers)
      .set({
        failedLoginCount: sql`${appUsers.failedLoginCount} + 1`,
        lockedUntil: sql`CASE WHEN ${appUsers.failedLoginCount} + 1 >= ${MAX_FAILED_ATTEMPTS}
          THEN now() + make_interval(mins => ${LOCKOUT_MINUTES}) ELSE NULL END`,
        updatedAt: now,
      })
      .where(eq(appUsers.id, user.id));
    await recordAudit({
      action: "auth.login.failed",
      entityType: "app_user",
      entityId: user.id,
      metadata: { ...meta, reason: "bad_password" },
    });
    return { ok: false, reason: "invalid" };
  }

  // Correct password but account not usable: same generic answer.
  if (user.status !== "ACTIVE") {
    await recordAudit({
      action: "auth.login.failed",
      entityType: "app_user",
      entityId: user.id,
      metadata: { ...meta, reason: `status_${user.status.toLowerCase()}` },
    });
    return { ok: false, reason: "invalid" };
  }

  await db
    .update(appUsers)
    .set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: now, updatedAt: now })
    .where(eq(appUsers.id, user.id));
  await recordAudit({
    action: "auth.login.succeeded",
    entityType: "app_user",
    entityId: user.id,
    actorUserId: user.id,
    metadata: meta,
  });
  return { ok: true, userId: user.id };
}

async function ipFailureCount(ip: string): Promise<number> {
  const since = new Date(Date.now() - IP_WINDOW_MINUTES * 60 * 1000);
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.action, "auth.login.failed"),
        gte(auditLogs.occurredAt, since),
        sql`${auditLogs.metadata}->>'ip' = ${ip}`,
      ),
    );
  return row?.n ?? 0;
}
