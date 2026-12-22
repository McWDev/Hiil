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

export async function recordAudit(event: AuditEvent): Promise<void> {
  await db.insert(auditLogs).values({
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId ?? null,
    actorUserId: event.actorUserId ?? null,
    branchId: event.branchId ?? null,
    requestId: event.requestId ?? null,
    metadata: event.metadata ?? {},
  });
}
