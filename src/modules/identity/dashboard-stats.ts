import "server-only";
import { and, desc, eq, gt, gte, isNull, or, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, auditLogs, sessions } from "@/src/shared/db/schema";
import type { SessionUser } from "@/src/shared/auth/session";

export type InstitutionStats = {
  activeUsers: number;
  activeSessions: number;
  signIns24h: number;
  failedSignIns24h: number;
};

export type ActivityItem = {
  id: string;
  action: string;
  occurredAt: Date;
  /** Seconds since the event, measured by the database clock. */
  ageSeconds: number;
};

/**
 * Institution-wide security overview. Main Center scope only
 * (docs/RBAC_SECURITY.md: cross-branch reads are denied by default).
 */
export async function getInstitutionStats(viewer: SessionUser): Promise<InstitutionStats | null> {
  if (!viewer.isMainCenter) return null;

  const [[users], [activeSessions], [audit]] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(appUsers)
      .where(eq(appUsers.status, "ACTIVE")),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(sessions)
      .where(and(isNull(sessions.revokedAt), gt(sessions.expiresAt, sql`now()`))),
    db
      .select({
        ok: sql<number>`count(*) filter (where ${auditLogs.action} = 'auth.login.succeeded')::int`,
        failed: sql<number>`count(*) filter (where ${auditLogs.action} = 'auth.login.failed')::int`,
      })
      .from(auditLogs)
      .where(gte(auditLogs.occurredAt, sql`now() - interval '24 hours'`)),
  ]);

  return {
    activeUsers: users?.n ?? 0,
    activeSessions: activeSessions?.n ?? 0,
    signIns24h: audit?.ok ?? 0,
    failedSignIns24h: audit?.failed ?? 0,
  };
}

/** The viewer's own recent account activity (always allowed: own records). */
export async function getMyRecentActivity(viewer: SessionUser, limit = 6): Promise<ActivityItem[]> {
  return db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      occurredAt: auditLogs.occurredAt,
      ageSeconds: sql<number>`greatest(0, extract(epoch from (now() - ${auditLogs.occurredAt})))::int`,
    })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.entityType, "app_user"),
        or(eq(auditLogs.entityId, viewer.id), eq(auditLogs.actorUserId, viewer.id)),
      ),
    )
    .orderBy(desc(auditLogs.occurredAt))
    .limit(limit);
}
