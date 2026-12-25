import "server-only";
import { and, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/src/shared/db/client";
import {
  branchChangeRequests,
  branches,
  classSections,
  payments,
  staff,
  studentCharges,
  studentEnrollments,
  studentTransfers,
  students,
  userBranchScopes,
  type BranchStatus,
} from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { canEverywhere, type Access } from "@/src/modules/identity/rbac/policy";
import { canEditBranch, canViewBranch } from "./queries";
import { BRANCH_CODE_PATTERN, TRANSITIONS, canTransition, type BranchAction } from "./lifecycle";

/**
 * Branch use cases. Each re-checks permission and state on the server inside a
 * transaction that locks the branch row, and writes an audit event in the same
 * transaction (docs/WORKFLOWS.md §1: record actor, decision, timestamp, reason).
 */

type Field = "code" | "name" | "address" | "phone" | "email" | "requestedStartDate" | "reason";
export type BranchFieldErrors = Partial<Record<Field, string[]>>;
export type BranchResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error?: string; fieldErrors?: BranchFieldErrors };

const fail = (error: string) => ({ ok: false as const, error });
const NOT_FOUND = "This branch does not exist or is outside your access.";

const optional = (max: number, message = "Too long.") =>
  z
    .string()
    .trim()
    .max(max, { error: message })
    .transform((v) => v || null);

export const DetailsSchema = z.object({
  name: z.string().trim().min(2, { error: "Enter the branch name." }).max(160, { error: "Too long." }),
  address: optional(500),
  phone: z
    .string()
    .trim()
    .max(40, { error: "Too long." })
    .regex(/^[0-9+()\-\s]*$/, { error: "Use digits, spaces and + ( ) - only." })
    .transform((v) => v || null),
  email: z
    .union([z.literal(""), z.email({ error: "Enter a valid email address." }).max(255)])
    .transform((v) => (v ? v.toLowerCase() : null)),
  requestedStartDate: z
    .union([z.literal(""), z.iso.date({ error: "Use a valid date." })])
    .transform((v) => v || null),
});

const CodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(BRANCH_CODE_PATTERN, { error: "Use 2–30 capital letters, digits or dashes, e.g. HGA-01." });

export type BranchDetailsInput = z.input<typeof DetailsSchema>;

/* ------------------------------------------------------------------ */
/* Create a branch (BR-01, BR-02)                                     */
/* ------------------------------------------------------------------ */

/**
 * Main Center approvers create an Active branch directly. Others (e.g. Branch
 * Admins) create a request that waits for Main Center approval.
 */
export async function createBranch(
  access: Access,
  input: BranchDetailsInput & { code: string },
): Promise<BranchResult<{ branchId: string; status: BranchStatus }>> {
  // Only Main Center admins create branches, and a new branch opens at once (no approval step).
  if (!canEverywhere(access, "branches.create")) return fail("You do not have permission to create branches. Only Main Center admins can.");
  const details = DetailsSchema.safeParse(input);
  const code = CodeSchema.safeParse(input.code);
  if (!details.success || !code.success) {
    return {
      ok: false,
      fieldErrors: {
        ...(details.success ? {} : z.flattenError(details.error).fieldErrors),
        ...(code.success ? {} : { code: z.flattenError(code.error).formErrors }),
      },
    };
  }

  try {
    return await db.transaction(async (tx) => {
      // Codes are never reused, even after rejection or archival (rows are never deleted).
      const [taken] = await tx.select({ id: branches.id }).from(branches).where(eq(branches.code, code.data)).limit(1);
      if (taken) return { ok: false, fieldErrors: { code: ["This code is already in use or was used before. Codes are never reused."] } } as const;

      const [branch] = await tx
        .insert(branches)
        .values({
          code: code.data,
          ...details.data,
          submittedBy: access.user.id,
          status: "ACTIVE",
          decidedAt: sql`now()`,
          decidedBy: access.user.id,
          activatedAt: sql`now()`,
        })
        .returning({ id: branches.id, status: branches.status });
      await recordAudit(
        {
          action: "branch.created",
          entityType: "branch",
          entityId: branch!.id,
          branchId: branch!.id,
          actorUserId: access.user.id,
          metadata: { code: code.data, name: details.data.name, status: branch!.status },
        },
        tx,
      );
      return { ok: true, branchId: branch!.id, status: branch!.status } as const;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") {
      return { ok: false, fieldErrors: { code: ["This code is already in use or was used before. Codes are never reused."] } };
    }
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Edit details                                                       */
/* ------------------------------------------------------------------ */

export async function updateBranchDetails(
  access: Access,
  branchId: string,
  input: BranchDetailsInput,
): Promise<BranchResult<{ changed: boolean }>> {
  const parsed = DetailsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: z.flattenError(parsed.error).fieldErrors };
  if (!/^[0-9a-f-]{36}$/i.test(branchId)) return fail(NOT_FOUND);

  return db.transaction(async (tx) => {
    const [b] = await tx.select().from(branches).where(eq(branches.id, branchId)).for("update");
    if (!b || !canViewBranch(access, b)) return fail(NOT_FOUND);
    if (!canEditBranch(access, b)) return fail("You cannot change this branch's details.");

    const before = { name: b.name, address: b.address, phone: b.phone, email: b.email, requestedStartDate: b.requestedStartDate };
    const changed = (Object.keys(before) as (keyof typeof before)[]).filter((k) => before[k] !== parsed.data[k]);
    if (changed.length === 0) return { ok: true, changed: false } as const;

    await tx.update(branches).set({ ...parsed.data, updatedAt: sql`now()` }).where(eq(branches.id, branchId));
    await recordAudit(
      {
        action: "branch.updated",
        entityType: "branch",
        entityId: branchId,
        branchId,
        actorUserId: access.user.id,
        metadata: {
          before: Object.fromEntries(changed.map((k) => [k, before[k]])),
          after: Object.fromEntries(changed.map((k) => [k, parsed.data[k]])),
        },
      },
      tx,
    );
    return { ok: true, changed: true } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Decisions and status changes (BR-03, BR-04, BR-05)                 */
/* ------------------------------------------------------------------ */

export async function transitionBranch(
  access: Access,
  branchId: string,
  action: BranchAction,
  reason: string | null,
): Promise<BranchResult<{ status: string }>> {
  const t = TRANSITIONS[action];
  if (!t) return fail("Unknown action.");
  const note = reason?.trim().slice(0, 1000) || null;
  if (t.reasonRequired && !note) return { ok: false, fieldErrors: { reason: ["Please give a reason."] } };
  if (!/^[0-9a-f-]{36}$/i.test(branchId)) return fail(NOT_FOUND);

  return db.transaction(async (tx) => {
    const [b] = await tx.select().from(branches).where(eq(branches.id, branchId)).for("update");
    if (!b || !canViewBranch(access, b)) return fail(NOT_FOUND);
    if (!canTransition(access, action, b.status)) {
      return t.from.includes(b.status)
        ? fail("Only Main Center can make this decision.")
        : fail(`A branch that is ${b.status.toLowerCase().replace("_", " ")} cannot be ${t.done}.`);
    }

    if (action === "archive") {
      const blockers = await archiveBlockers(tx, branchId);
      if (blockers.length) return fail(`Move these out of the branch first: ${blockers.join(", ")}.`);
      // An archived branch can no longer change: close any open change request (BR-07).
      await tx
        .update(branchChangeRequests)
        .set({ status: "CANCELLED", decidedAt: sql`now()`, decidedBy: access.user.id, decisionReason: "Branch archived" })
        .where(and(eq(branchChangeRequests.branchId, branchId), eq(branchChangeRequests.status, "PENDING")));
      // Students can no longer move into it. (Moving out is blocked above while it has active students.)
      await tx
        .update(studentTransfers)
        .set({ status: "CANCELLED", decisionAt: sql`now()`, decisionBy: access.user.id, decisionReason: "Destination branch archived" })
        .where(and(eq(studentTransfers.toBranchId, branchId), inArray(studentTransfers.status, ["PENDING", "APPROVED"])));
    }

    const decision = action === "approve" || action === "reject";
    await tx
      .update(branches)
      .set({
        status: t.to,
        updatedAt: sql`now()`,
        ...(decision ? { decidedAt: sql`now()`, decidedBy: access.user.id, decisionReason: note } : {}),
        ...(action === "activate" ? { activatedAt: sql`now()` } : {}),
      })
      .where(eq(branches.id, branchId));
    await recordAudit(
      {
        action: `branch.${t.done}`,
        entityType: "branch",
        entityId: branchId,
        branchId,
        actorUserId: access.user.id,
        metadata: { from: b.status, to: t.to, reason: note },
      },
      tx,
    );
    return { ok: true, status: t.to } as const;
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** What still lives in a branch and must be moved before archiving it. */
async function archiveBlockers(tx: Tx, branchId: string): Promise<string[]> {
  // One statement: a transaction's client must not run queries concurrently.
  const count = (q: SQL) => sql<number>`(${q})::int`;
  const [row] = await tx
    .select({
      people: count(sql`select count(*) from ${userBranchScopes} where ${eq(userBranchScopes.branchId, branchId)}`),
      enrolled: count(
        sql`select count(*) from ${studentEnrollments} where ${and(eq(studentEnrollments.branchId, branchId), eq(studentEnrollments.status, "ACTIVE"))}`,
      ),
      students: count(sql`select count(*) from ${students} where ${and(eq(students.branchId, branchId), eq(students.status, "ACTIVE"))}`),
      employed: count(
        sql`select count(*) from ${staff} where ${and(eq(staff.branchId, branchId), ne(staff.employmentStatus, "TERMINATED"))}`,
      ),
    })
    .from(sql`(select 1) as one`);
  const { people, students: owned, enrolled, employed } = row!;
  const out: string[] = [];
  if (people) out.push(`${people} user account${people === 1 ? "" : "s"}`);
  if (owned) out.push(`${owned} active student${owned === 1 ? "" : "s"}`);
  if (enrolled) out.push(`${enrolled} active enrollment${enrolled === 1 ? "" : "s"}`);
  if (employed) out.push(`${employed} staff record${employed === 1 ? "" : "s"}`);
  return out;
}

/* ------------------------------------------------------------------ */
/* Delete (a branch that was never used)                              */
/* ------------------------------------------------------------------ */

const USE_LABEL = {
  students: ["student", "students"],
  classes: ["class", "classes"],
  enrollments: ["class enrollment", "class enrollments"],
  staff: ["staff record", "staff records"],
  people: ["assigned user", "assigned users"],
  transfers: ["student transfer", "student transfers"],
  changes: ["change request", "change requests"],
  charges: ["fee charge", "fee charges"],
  payments: ["payment", "payments"],
} as const;

/** Everything that refers to the branch, counted in one statement. */
export async function branchUsage(tx: Tx | typeof db, branchId: string): Promise<string[]> {
  const n = (table: SQL, where: SQL) => sql<number>`(select count(*) from ${table} where ${where})::int`;
  const [row] = await tx
    .select({
      students: n(sql`${students}`, eq(students.branchId, branchId)),
      classes: n(sql`${classSections}`, eq(classSections.branchId, branchId)),
      enrollments: n(sql`${studentEnrollments}`, eq(studentEnrollments.branchId, branchId)),
      staff: n(sql`${staff}`, eq(staff.branchId, branchId)),
      people: n(sql`${userBranchScopes}`, eq(userBranchScopes.branchId, branchId)),
      transfers: n(sql`${studentTransfers}`, sql`${studentTransfers.fromBranchId} = ${branchId} or ${studentTransfers.toBranchId} = ${branchId}`),
      changes: n(sql`${branchChangeRequests}`, eq(branchChangeRequests.branchId, branchId)),
      charges: n(sql`${studentCharges}`, eq(studentCharges.branchId, branchId)),
      payments: n(sql`${payments}`, eq(payments.branchId, branchId)),
    })
    .from(sql`(select 1) as one`);
  return (Object.keys(USE_LABEL) as (keyof typeof USE_LABEL)[])
    .filter((k) => (row?.[k] ?? 0) > 0)
    .map((k) => `${row![k]} ${USE_LABEL[k][row![k] === 1 ? 0 : 1]}`);
}

/**
 * Removes a branch that is no longer needed. Only a branch that was never used can
 * go: anything with students, classes, staff, users or history is archived instead,
 * so no record loses its branch. The audit trail keeps a "branch.deleted" entry.
 */
export async function deleteBranch(access: Access, branchId: string, reason: string): Promise<BranchResult> {
  const note = reason.trim().slice(0, 1000);
  if (!canEverywhere(access, "branches.create")) return fail("Only Main Center admins can delete branches.");
  if (!/^[0-9a-f-]{36}$/i.test(branchId)) return fail("This branch does not exist.");
  if (!note) return { ok: false, fieldErrors: { reason: ["Say why the branch is being deleted."] } };

  return db.transaction(async (tx) => {
    const [b] = await tx.select().from(branches).where(eq(branches.id, branchId)).for("update");
    if (!b) return fail("This branch does not exist.");
    const used = await branchUsage(tx, branchId);
    if (used.length) return fail(`This branch has been used (${used.join(", ")}), so it cannot be deleted. Archive it instead.`);
    await recordAudit(
      {
        action: "branch.deleted",
        entityType: "branch",
        entityId: branchId,
        branchId: null,
        actorUserId: access.user.id,
        metadata: { code: b.code, name: b.name, status: b.status, reason: note },
      },
      tx,
    );
    await tx.delete(branches).where(eq(branches.id, branchId));
    return { ok: true } as const;
  });
}
