import "server-only";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, auditLogs, userBranchScopes } from "@/src/shared/db/schema";
import type { SessionUser } from "@/src/shared/auth/session";
import { canEverywhere, scopeFor, type Access } from "./rbac/policy";

export type ActivityItem = {
  id: string;
  action: string;
  occurredAt: Date;
  /** Seconds since the event, measured by the database clock. */
  ageSeconds: number;
};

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
 * Holders of institution-wide `audit.view` see everyone; others see only their own account.
 */
export async function getSignInSeries(access: Access, days = 14): Promise<SignInDay[]> {
  const viewer = access.user;
  const scope = canEverywhere(access, "audit.view")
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

/**
 * Accounts per status, in lifecycle order. Needs `users.view`: institution-wide
 * holders count every account; branch holders count accounts assigned to their branches.
 * Returns null without the permission.
 */
export async function getAccountStatusCounts(access: Access): Promise<StatusCount[] | null> {
  const scope = scopeFor(access, "users.view");
  if (scope !== "all" && scope.length === 0) return access.branch.has("users.view") ? zeroCounts() : null;
  const inBranches =
    scope === "all"
      ? sql`true`
      : sql`exists (select 1 from ${userBranchScopes} where ${userBranchScopes.userId} = ${appUsers.id}
               and ${inArray(userBranchScopes.branchId, [...scope])})`;
  const rows = await db
    .select({ status: appUsers.status, count: sql<number>`count(*)::int` })
    .from(appUsers)
    .where(inBranches)
    .groupBy(appUsers.status);
  const order = ["ACTIVE", "INVITED", "SUSPENDED", "DISABLED"] as const;
  return order.map((status) => ({ status, count: rows.find((r) => r.status === status)?.count ?? 0 }));
}

function zeroCounts(): StatusCount[] {
  return (["ACTIVE", "INVITED", "SUSPENDED", "DISABLED"] as const).map((status) => ({ status, count: 0 }));
}
