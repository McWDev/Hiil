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

/* ---------------- Chart data ---------------- */

export type SignInDay = {
  /** ISO date (YYYY-MM-DD, UTC). */
  date: string;
  succeeded: number;
  failed: number;
};

/**
 * Successful vs failed sign-ins per UTC day for the last `days` days (zero-filled).
 * Main Center sees the whole institution; everyone else sees only their own account.
 */
export async function getSignInSeries(viewer: SessionUser, days = 14): Promise<SignInDay[]> {
  const scope = viewer.isMainCenter
    ? sql`true`
    : sql`(a.entity_id = ${viewer.id} or a.actor_user_id = ${viewer.id})`;

  const result = await db.execute<{ day: string; succeeded: number; failed: number }>(sql`
    with days as (
      select generate_series(
        (now() at time zone 'utc')::date - ${days - 1}::int,
        (now() at time zone 'utc')::date,
        interval '1 day'
      )::date as day
    )
    select
      to_char(d.day, 'YYYY-MM-DD') as day,
      count(a.id) filter (where a.action = 'auth.login.succeeded')::int as succeeded,
      count(a.id) filter (where a.action = 'auth.login.failed')::int as failed
    from days d
    left join ${auditLogs} a
      on (a.occurred_at at time zone 'utc')::date = d.day
     and a.action in ('auth.login.succeeded', 'auth.login.failed')
     and ${scope}
    group by d.day
    order by d.day
  `);

  return result.rows.map((r) => ({ date: r.day, succeeded: Number(r.succeeded), failed: Number(r.failed) }));
}

export type StatusCount = { status: "ACTIVE" | "INVITED" | "SUSPENDED" | "DISABLED"; count: number };

/** Accounts per status, in lifecycle order. Main Center only. */
export async function getAccountStatusCounts(viewer: SessionUser): Promise<StatusCount[] | null> {
  if (!viewer.isMainCenter) return null;
  const rows = await db
    .select({ status: appUsers.status, count: sql<number>`count(*)::int` })
    .from(appUsers)
    .groupBy(appUsers.status);
  const order = ["ACTIVE", "INVITED", "SUSPENDED", "DISABLED"] as const;
  return order.map((status) => ({ status, count: rows.find((r) => r.status === status)?.count ?? 0 }));
}
