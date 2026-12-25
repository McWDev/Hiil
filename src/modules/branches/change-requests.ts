import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/src/shared/db/client";
import {
  appUsers,
  branchChangeRequests,
  branches,
  type BranchChanges,
  type BranchStatus,
  type ChangeRequestStatus,
} from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { can, canEverywhere, type Access } from "@/src/modules/identity/rbac/policy";
import { DetailsSchema, type BranchFieldErrors, type BranchResult } from "./commands";
import { canViewBranch } from "./queries";

/**
 * BR-07: branch change requests. A branch's name and contact details are controlled
 * by Main Center: Branch Admins ask for a change, Main Center approves (which
 * applies it) or rejects it with a reason. One open request per branch.
 */

export const CHANGE_FIELDS = ["name", "address", "phone", "email"] as const;
export type ChangeField = (typeof CHANGE_FIELDS)[number];
export const CHANGE_FIELD_LABEL: Record<ChangeField, string> = {
  name: "Name",
  address: "Location / address",
  phone: "Phone",
  email: "Email",
};

/** Branches whose details can be changed by request: operating ones. */
const REQUESTABLE: BranchStatus[] = ["ACTIVE", "SUSPENDED"];

const NOT_FOUND = "This branch does not exist or is outside your access.";
const REQUEST_NOT_FOUND = "This change request does not exist or is outside your access.";
const fail = (error: string) => ({ ok: false as const, error });
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

/** Main Center approvers decide requests (and edit details directly). */
export const canDecideChanges = (access: Access) => canEverywhere(access, "branches.approve");

/** May the actor ask Main Center to change this branch's details? */
export function canRequestChange(access: Access, b: { id: string; status: BranchStatus }): boolean {
  return REQUESTABLE.includes(b.status) && can(access, "branches.changes.request", b.id) && !canDecideChanges(access);
}

const ChangeSchema = DetailsSchema.pick({ name: true, address: true, phone: true, email: true });
export type ChangeInput = z.input<typeof ChangeSchema>;

/* ------------------------------------------------------------------ */
/* Commands                                                           */
/* ------------------------------------------------------------------ */

export async function requestBranchChange(
  access: Access,
  branchId: string,
  input: ChangeInput,
  reason: string,
): Promise<BranchResult<{ requestId: string }>> {
  const parsed = ChangeSchema.safeParse(input);
  const note = reason.trim().slice(0, 1000);
  const fieldErrors: BranchFieldErrors = parsed.success ? {} : z.flattenError(parsed.error).fieldErrors;
  if (!note) fieldErrors.reason = ["Explain why the change is needed."];
  if (!parsed.success || !note) return { ok: false, fieldErrors };
  if (!isUuid(branchId)) return fail(NOT_FOUND);

  try {
    return await db.transaction(async (tx) => {
      const [b] = await tx.select().from(branches).where(eq(branches.id, branchId)).for("update");
      if (!b || !canViewBranch(access, b)) return fail(NOT_FOUND);
      if (!canRequestChange(access, b)) return fail("You cannot request changes for this branch.");

      const changes: BranchChanges = {};
      for (const f of CHANGE_FIELDS) {
        if (b[f] !== parsed.data[f]) changes[f] = { from: b[f], to: parsed.data[f] };
      }
      if (Object.keys(changes).length === 0) {
        return { ok: false, fieldErrors: { name: ["Change at least one detail."] } } as const;
      }

      const [open] = await tx
        .select({ id: branchChangeRequests.id })
        .from(branchChangeRequests)
        .where(and(eq(branchChangeRequests.branchId, branchId), eq(branchChangeRequests.status, "PENDING")));
      if (open) return fail(PENDING_EXISTS);

      const [req] = await tx
        .insert(branchChangeRequests)
        .values({ branchId, changes, reason: note, requestedBy: access.user.id })
        .returning({ id: branchChangeRequests.id });
      await recordAudit(
        {
          action: "branch.change_requested",
          entityType: "branch",
          entityId: branchId,
          branchId,
          actorUserId: access.user.id,
          metadata: { requestId: req!.id, fields: Object.keys(changes), reason: note },
        },
        tx,
      );
      return { ok: true, requestId: req!.id } as const;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") return fail(PENDING_EXISTS);
    throw e;
  }
}

const PENDING_EXISTS = "This branch already has a change request waiting. Cancel it or wait for Main Center's decision.";

export type ChangeDecision = "approve" | "reject";

export async function decideBranchChange(
  access: Access,
  requestId: string,
  decision: ChangeDecision,
  reason: string | null,
): Promise<BranchResult<{ status: ChangeRequestStatus }>> {
  const note = reason?.trim().slice(0, 1000) || null;
  if (decision !== "approve" && decision !== "reject") return fail("Unknown decision.");
  if (decision === "reject" && !note) return { ok: false, fieldErrors: { reason: ["Please give a reason."] } };
  if (!isUuid(requestId)) return fail(REQUEST_NOT_FOUND);
  if (!canDecideChanges(access)) return fail("Only Main Center can decide change requests.");

  return db.transaction(async (tx) => {
    // Lock order: branch, then request (same as requestBranchChange).
    const [peek] = await tx
      .select({ branchId: branchChangeRequests.branchId })
      .from(branchChangeRequests)
      .where(eq(branchChangeRequests.id, requestId));
    if (!peek) return fail(REQUEST_NOT_FOUND);
    const [b] = await tx.select().from(branches).where(eq(branches.id, peek.branchId)).for("update");
    const [req] = await tx.select().from(branchChangeRequests).where(eq(branchChangeRequests.id, requestId)).for("update");
    if (!b || !req) return fail(REQUEST_NOT_FOUND);
    if (req.status !== "PENDING") return fail(`This request was already ${req.status.toLowerCase()}.`);

    const fields = Object.keys(req.changes) as ChangeField[];
    if (decision === "approve") {
      if (!REQUESTABLE.includes(b.status)) return fail("The branch is no longer operating, so the change cannot be applied.");
      // Refuse to overwrite edits made after the request: the requester saw other values.
      const stale = fields.filter((f) => b[f] !== req.changes[f]!.from);
      if (stale.length) {
        return fail(
          `The branch's ${stale.map((f) => CHANGE_FIELD_LABEL[f].toLowerCase()).join(", ")} changed after this request was made. Reject it and ask for a new request.`,
        );
      }
      const after = Object.fromEntries(fields.map((f) => [f, req.changes[f]!.to]));
      await tx.update(branches).set({ ...after, updatedAt: sql`now()` }).where(eq(branches.id, b.id));
    }

    const status = decision === "approve" ? "APPROVED" : "REJECTED";
    await tx
      .update(branchChangeRequests)
      .set({ status, decidedBy: access.user.id, decidedAt: sql`now()`, decisionReason: note })
      .where(eq(branchChangeRequests.id, requestId));
    await recordAudit(
      {
        action: decision === "approve" ? "branch.change_approved" : "branch.change_rejected",
        entityType: "branch",
        entityId: b.id,
        branchId: b.id,
        actorUserId: access.user.id,
        metadata: {
          requestId,
          fields,
          reason: note,
          ...(decision === "approve"
            ? {
                before: Object.fromEntries(fields.map((f) => [f, req.changes[f]!.from])),
                after: Object.fromEntries(fields.map((f) => [f, req.changes[f]!.to])),
              }
            : {}),
        },
      },
      tx,
    );
    return { ok: true, status } as const;
  });
}

/** The requester withdraws their own open request. */
export async function cancelBranchChange(access: Access, requestId: string): Promise<BranchResult> {
  if (!isUuid(requestId)) return fail(REQUEST_NOT_FOUND);
  return db.transaction(async (tx) => {
    const [req] = await tx.select().from(branchChangeRequests).where(eq(branchChangeRequests.id, requestId)).for("update");
    if (!req || req.requestedBy !== access.user.id) return fail(REQUEST_NOT_FOUND);
    if (req.status !== "PENDING") return fail(`This request was already ${req.status.toLowerCase()}.`);
    await tx
      .update(branchChangeRequests)
      .set({ status: "CANCELLED", decidedAt: sql`now()` })
      .where(eq(branchChangeRequests.id, requestId));
    await recordAudit(
      {
        action: "branch.change_cancelled",
        entityType: "branch",
        entityId: req.branchId,
        branchId: req.branchId,
        actorUserId: access.user.id,
        metadata: { requestId },
      },
      tx,
    );
    return { ok: true } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Queries                                                            */
/* ------------------------------------------------------------------ */

export type ChangeRequestView = {
  id: string;
  status: ChangeRequestStatus;
  changes: BranchChanges;
  reason: string;
  requestedAt: Date;
  requestedBy: string | null;
  requestedByName: string | null;
  decidedAt: Date | null;
  decidedByName: string | null;
  decisionReason: string | null;
};

const viewColumns = {
  id: branchChangeRequests.id,
  status: branchChangeRequests.status,
  changes: branchChangeRequests.changes,
  reason: branchChangeRequests.reason,
  requestedAt: branchChangeRequests.requestedAt,
  requestedBy: branchChangeRequests.requestedBy,
  requestedByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${branchChangeRequests.requestedBy})`,
  decidedAt: branchChangeRequests.decidedAt,
  decidedByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${branchChangeRequests.decidedBy})`,
  decisionReason: branchChangeRequests.decisionReason,
};

/** Open and recent requests of a branch the caller has already been allowed to view. */
export async function getBranchChangeRequests(branchId: string): Promise<{ open: ChangeRequestView | null; past: ChangeRequestView[] }> {
  const rows = await db
    .select(viewColumns)
    .from(branchChangeRequests)
    .where(eq(branchChangeRequests.branchId, branchId))
    .orderBy(desc(branchChangeRequests.requestedAt))
    .limit(11);
  return { open: rows.find((r) => r.status === "PENDING") ?? null, past: rows.filter((r) => r.status !== "PENDING").slice(0, 10) };
}

export type PendingChange = { id: string; branchId: string; branchName: string; branchCode: string; requestedAt: Date; requestedByName: string | null; fields: ChangeField[] };

/** Open change requests across the institution, oldest first (Main Center approvers only). */
export async function listPendingChanges(access: Access, limit = 50): Promise<{ total: number; items: PendingChange[] } | null> {
  if (!canDecideChanges(access)) return null;
  const pending = eq(branchChangeRequests.status, "PENDING");
  const [rows, [count]] = await Promise.all([
    db
      .select({
        id: branchChangeRequests.id,
        branchId: branches.id,
        branchName: branches.name,
        branchCode: branches.code,
        requestedAt: branchChangeRequests.requestedAt,
        requestedByName: viewColumns.requestedByName,
        changes: branchChangeRequests.changes,
      })
      .from(branchChangeRequests)
      .innerJoin(branches, eq(branches.id, branchChangeRequests.branchId))
      .where(pending)
      .orderBy(asc(branchChangeRequests.requestedAt))
      .limit(limit),
    db.select({ n: sql<number>`count(*)::int` }).from(branchChangeRequests).where(pending),
  ]);
  return {
    total: count?.n ?? 0,
    items: rows.map(({ changes, ...r }) => ({ ...r, fields: Object.keys(changes) as ChangeField[] })),
  };
}
