import "server-only";
import { db } from "@/src/shared/db/client";
import { auditLogs } from "@/src/shared/db/schema";

export type AuditEvent = {
  action: string; // e.g. "auth.login.succeeded"
  entityType: string; // e.g. "app_user"
  entityId?: string | null;
  actorUserId?: string | null;
  branchId?: string | null;
  requestId?: string | null;
  /** Safe metadata only: never passwords, tokens or unnecessary personal data. */
  metadata?: Record<string, unknown>;
};

/** The database, or an open transaction (so the audit row commits or rolls back with the change). */
export type AuditExecutor = Pick<typeof db, "insert">;

export async function recordAudit(event: AuditEvent, executor: AuditExecutor = db): Promise<void> {
  await executor.insert(auditLogs).values({
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId ?? null,
    actorUserId: event.actorUserId ?? null,
    branchId: event.branchId ?? null,
    requestId: event.requestId ?? null,
    metadata: event.metadata ?? {},
  });
}
