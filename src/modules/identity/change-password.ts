import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, auditLogs, sessions } from "@/src/shared/db/schema";
import { hashPassword, verifyPassword } from "@/src/shared/auth/password";
import { passwordPolicyErrors } from "@/src/shared/auth/password-policy";
import { recordAudit } from "@/src/shared/audit/audit";

/**
 * Change-password use case (docs/RBAC_SECURITY.md §5):
 * - the current password is re-verified (a stolen session alone is not enough);
 * - wrong current passwords are rate limited per account;
 * - the new password must pass the policy and differ from the current one;
 * - on success every session of the user is revoked (the caller issues a fresh
 *   one for the current browser) and the change is audited.
 */
export const CHANGE_MAX_FAILURES = 5;
export const CHANGE_WINDOW_MINUTES = 15;

export type ChangePasswordInput = {
  userId: string;
  currentPassword: string;
  newPassword: string;
  ipAddress: string | null;
  userAgent: string | null;
};

export type ChangePasswordResult =
  | { ok: true }
  | { ok: false; reason: "rate_limited" | "wrong_current" | "same_as_current" | "not_allowed" }
  | { ok: false; reason: "weak"; problems: string[] };

export async function changeUserPassword(input: ChangePasswordInput): Promise<ChangePasswordResult> {
  const meta = { ip: input.ipAddress, userAgent: input.userAgent?.slice(0, 200) ?? null };
  const audit = (action: string, extra: Record<string, unknown> = {}) =>
    recordAudit({
      action,
      entityType: "app_user",
      entityId: input.userId,
      actorUserId: input.userId,
      metadata: { ...meta, ...extra },
    });

  if ((await recentFailures(input.userId)) >= CHANGE_MAX_FAILURES) {
    await audit("auth.password.change_blocked");
    return { ok: false, reason: "rate_limited" };
  }

  const [user] = await db
    .select({ username: appUsers.username, passwordHash: appUsers.passwordHash, status: appUsers.status })
    .from(appUsers)
    .where(eq(appUsers.id, input.userId))
    .limit(1);
  if (!user || user.status !== "ACTIVE" || !user.passwordHash) {
    return { ok: false, reason: "not_allowed" };
  }

  if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
    await audit("auth.password.change_failed", { reason: "wrong_current" });
    return { ok: false, reason: "wrong_current" };
  }

  const problems = passwordPolicyErrors(input.newPassword, { username: user.username });
  if (problems.length > 0) return { ok: false, reason: "weak", problems };

  if (await verifyPassword(user.passwordHash, input.newPassword)) {
    return { ok: false, reason: "same_as_current" };
  }

  const newHash = await hashPassword(input.newPassword);
  await db.transaction(async (tx) => {
    await tx
      .update(appUsers)
      .set({ passwordHash: newHash, failedLoginCount: 0, lockedUntil: null, updatedAt: sql`now()` })
      .where(eq(appUsers.id, input.userId));
    await tx
      .update(sessions)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(sessions.userId, input.userId), isNull(sessions.revokedAt)));
  });
  await audit("auth.password.changed");
  return { ok: true };
}

async function recentFailures(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.action, "auth.password.change_failed"),
        eq(auditLogs.entityType, "app_user"),
        eq(auditLogs.entityId, userId),
        sql`${auditLogs.occurredAt} > now() - make_interval(mins => ${CHANGE_WINDOW_MINUTES})`,
      ),
    );
  return row?.n ?? 0;
}
