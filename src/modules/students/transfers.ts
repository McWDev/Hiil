import "server-only";
import { aliasedTable, and, asc, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  appUsers,
  branches,
  classSections,
  studentEnrollments,
  studentTransfers,
  students,
  terms,
  type BranchStatus,
  type TransferStatus,
} from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { can, canEverywhere, canOperate, scopeFor, type Access } from "@/src/modules/identity/rbac/policy";

/**
 * Student transfers (ST-07, ST-08, WORKFLOWS §2). The source branch asks, Main Center
 * decides. Approval moves the student in one transaction: same student record and
 * number, the source class enrollment becomes TRANSFERRED, and the student can be
 * placed straight into a destination class. Branch users never edit branchId directly.
 */

export type TransferResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error?: string; fieldErrors?: Partial<Record<string, string[]>> };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const fail = (error: string) => ({ ok: false as const, error });
const fieldFail = (field: string, message: string) => ({ ok: false as const, fieldErrors: { [field]: [message] } });
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const NOT_FOUND = "This transfer does not exist or is outside your access.";

export const TRANSFER_STATUS_LABEL: Record<TransferStatus, string> = {
  PENDING: "Waiting for Main Center",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Withdrawn",
  COMPLETED: "Completed",
};

/** Asking for a transfer: the source branch must be active and the student active. */
export const canRequestTransfer = (access: Access, branch: { id: string; status: BranchStatus }) =>
  canOperate(access, "students.transfer.request", branch.id, branch.status);
export const canApproveTransfers = (access: Access) => canEverywhere(access, "transfers.approve");
export const canRejectTransfers = (access: Access) => canEverywhere(access, "transfers.reject");

/** Transfers the viewer can see: Main Center sees all; branches see those leaving or reaching them. */
function transferFilter(access: Access): SQL {
  const scope = scopeFor(access, "transfers.view");
  if (scope === "all") return sql`true`;
  return scope.length
    ? or(inArray(studentTransfers.fromBranchId, [...scope]), inArray(studentTransfers.toBranchId, [...scope]))!
    : sql`false`;
}
const canSeeTransfer = (access: Access, t: { fromBranchId: string; toBranchId: string }) =>
  can(access, "transfers.view", t.fromBranchId) || can(access, "transfers.view", t.toBranchId);

const branchName = async (tx: Tx, id: string) =>
  (await tx.select({ name: branches.name }).from(branches).where(eq(branches.id, id)))[0]?.name ?? "another branch";

/* ------------------------------------------------------------------ */
/* Request and withdraw                                               */
/* ------------------------------------------------------------------ */

export async function requestTransfer(
  access: Access,
  studentId: string,
  input: { toBranchId: string; reason: string },
): Promise<TransferResult<{ transferId: string }>> {
  const reason = input.reason.trim().slice(0, 1000);
  if (!isUuid(studentId)) return fail("This student does not exist or is outside your access.");
  if (!isUuid(input.toBranchId)) return fieldFail("toBranchId", "Choose the branch the student moves to.");
  if (!reason) return fieldFail("reason", "Explain why the student is transferring.");

  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ s: students, branchStatus: branches.status })
        .from(students)
        .innerJoin(branches, eq(branches.id, students.branchId))
        .where(eq(students.id, studentId))
        .for("update", { of: students });
      if (!row || !can(access, "students.view", row.s.branchId)) return fail("This student does not exist or is outside your access.");
      if (!canRequestTransfer(access, { id: row.s.branchId, status: row.branchStatus })) {
        return fail(row.branchStatus !== "ACTIVE" ? "The branch is not active, so transfers cannot be requested." : "You cannot request transfers.");
      }
      if (row.s.status !== "ACTIVE") return fail("Only active students can be transferred.");
      if (input.toBranchId === row.s.branchId) return fieldFail("toBranchId", "Choose a different branch.");
      const [dest] = await tx.select().from(branches).where(eq(branches.id, input.toBranchId));
      if (!dest || dest.status !== "ACTIVE") return fieldFail("toBranchId", "Choose an active branch.");
      const [open] = await tx
        .select({ id: studentTransfers.id })
        .from(studentTransfers)
        .where(and(eq(studentTransfers.studentId, studentId), inArray(studentTransfers.status, ["PENDING", "APPROVED"])));
      if (open) return fail("A transfer for this student is already waiting for a decision.");

      const [t] = await tx
        .insert(studentTransfers)
        .values({ studentId, fromBranchId: row.s.branchId, toBranchId: dest.id, reason, requestedBy: access.user.id })
        .returning({ id: studentTransfers.id });
      await recordAudit(
        {
          action: "transfer.requested",
          entityType: "student",
          entityId: studentId,
          branchId: row.s.branchId,
          actorUserId: access.user.id,
          metadata: { transferId: t!.id, to: dest.name, reason },
        },
        tx,
      );
      return { ok: true, transferId: t!.id } as const;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") return fail("A transfer for this student is already waiting for a decision.");
    throw e;
  }
}

/** Locks a transfer that is still waiting. */
async function lockPending(tx: Tx, access: Access, transferId: string) {
  const [t] = await tx.select().from(studentTransfers).where(eq(studentTransfers.id, transferId)).for("update");
  if (!t || !canSeeTransfer(access, t)) return { error: NOT_FOUND } as const;
  if (t.status !== "PENDING") return { error: `This transfer is already ${TRANSFER_STATUS_LABEL[t.status].toLowerCase()}.` } as const;
  return { t } as const;
}

/** The source branch (or Main Center) withdraws a request that has not been decided. */
export async function cancelTransfer(access: Access, transferId: string): Promise<TransferResult> {
  if (!isUuid(transferId)) return fail(NOT_FOUND);
  return db.transaction(async (tx) => {
    const locked = await lockPending(tx, access, transferId);
    if ("error" in locked) return fail(locked.error!);
    const { t } = locked;
    if (!can(access, "students.transfer.request", t.fromBranchId) && !canApproveTransfers(access)) {
      return fail("Only the branch that asked, or Main Center, can withdraw this request.");
    }
    await tx
      .update(studentTransfers)
      .set({ status: "CANCELLED", decisionBy: access.user.id, decisionAt: sql`now()`, decisionReason: "Withdrawn" })
      .where(eq(studentTransfers.id, transferId));
    await recordAudit(
      { action: "transfer.cancelled", entityType: "student", entityId: t.studentId, branchId: t.fromBranchId, actorUserId: access.user.id, metadata: { transferId } },
      tx,
    );
    return { ok: true } as const;
  });
}

/**
 * Called when a student stops being active: a waiting transfer no longer applies.
 * Runs inside the caller's transaction.
 */
export async function cancelOpenTransfer(tx: Tx, studentId: string, actorId: string, reason: string) {
  return tx
    .update(studentTransfers)
    .set({ status: "CANCELLED", decisionBy: actorId, decisionAt: sql`now()`, decisionReason: reason })
    .where(and(eq(studentTransfers.studentId, studentId), inArray(studentTransfers.status, ["PENDING", "APPROVED"])))
    .returning({ id: studentTransfers.id });
}

/* ------------------------------------------------------------------ */
/* Decide                                                             */
/* ------------------------------------------------------------------ */

export async function rejectTransfer(access: Access, transferId: string, reason: string): Promise<TransferResult> {
  const note = reason.trim().slice(0, 1000);
  if (!canRejectTransfers(access)) return fail("Only Main Center can decide transfers.");
  if (!isUuid(transferId)) return fail(NOT_FOUND);
  if (!note) return fieldFail("reason", "Give the reason for rejecting.");
  return db.transaction(async (tx) => {
    const locked = await lockPending(tx, access, transferId);
    if ("error" in locked) return fail(locked.error!);
    const { t } = locked;
    await tx
      .update(studentTransfers)
      .set({ status: "REJECTED", decisionBy: access.user.id, decisionAt: sql`now()`, decisionReason: note })
      .where(eq(studentTransfers.id, transferId));
    await recordAudit(
      {
        action: "transfer.rejected",
        entityType: "student",
        entityId: t.studentId,
        branchId: t.fromBranchId,
        actorUserId: access.user.id,
        metadata: { transferId, to: await branchName(tx, t.toBranchId), reason: note },
      },
      tx,
    );
    return { ok: true } as const;
  });
}

/**
 * Approves and completes the move. `placement` ("classId:termId", optional) puts the
 * student straight into a class of the destination branch.
 */
export async function approveTransfer(
  access: Access,
  transferId: string,
  input: { reason?: string; placement?: string },
): Promise<TransferResult> {
  if (!canApproveTransfers(access)) return fail("Only Main Center can decide transfers.");
  if (!isUuid(transferId)) return fail(NOT_FOUND);
  const note = input.reason?.trim().slice(0, 1000) || null;
  const [classId = "", termId = ""] = (input.placement ?? "").split(":");
  if (classId && (!isUuid(classId) || !isUuid(termId))) return fieldFail("placement", "Choose a class and term, or leave it empty.");

  try {
    return await db.transaction(async (tx) => {
      const locked = await lockPending(tx, access, transferId);
      if ("error" in locked) return fail(locked.error!);
      const { t } = locked;
      const [s] = await tx.select().from(students).where(eq(students.id, t.studentId)).for("update");
      if (!s || s.status !== "ACTIVE") return fail("The student is no longer active. Reject or withdraw this request.");
      if (s.branchId !== t.fromBranchId) return fail("The student has already moved branch. Reject this request.");
      const [dest] = await tx.select().from(branches).where(eq(branches.id, t.toBranchId));
      if (!dest || dest.status !== "ACTIVE") return fail("The destination branch is no longer active.");
      const fromName = await branchName(tx, t.fromBranchId);

      // Optional destination class: checked under a lock so capacity holds.
      let place: { classId: string; className: string; termId: string; startsOn: string } | null = null;
      if (classId) {
        const [c] = await tx
          .select({ cls: classSections, yearStatus: academicYears.status })
          .from(classSections)
          .innerJoin(academicYears, eq(academicYears.id, classSections.academicYearId))
          .where(eq(classSections.id, classId))
          .for("update", { of: classSections });
        if (!c || c.cls.branchId !== dest.id) return fieldFail("placement", `Choose a class of ${dest.name}.`);
        if (c.yearStatus === "CLOSED") return fieldFail("placement", "That class belongs to a closed year.");
        const [term] = await tx.select().from(terms).where(and(eq(terms.id, termId), eq(terms.academicYearId, c.cls.academicYearId)));
        if (!term) return fieldFail("placement", "Choose a term of the class's year.");
        const today = (await tx.execute<{ d: string }>(sql`select current_date::text as d`)).rows[0]!.d;
        if (today > term.endsOn) return fieldFail("placement", `${term.name} has already ended.`);
        if (c.cls.capacity !== null) {
          const [cnt] = await tx
            .select({ n: sql<number>`count(*)::int` })
            .from(studentEnrollments)
            .where(and(eq(studentEnrollments.classSectionId, classId), eq(studentEnrollments.status, "ACTIVE")));
          if ((cnt?.n ?? 0) >= c.cls.capacity) return fieldFail("placement", `${c.cls.name} is full.`);
        }
        place = { classId, className: c.cls.name, termId, startsOn: today > term.startsOn ? today : term.startsOn };
      }

      // 1. Close the source class (history kept, marked as transferred).
      const [closed] = await tx
        .update(studentEnrollments)
        .set({
          status: "TRANSFERRED",
          endsOn: sql`greatest(${studentEnrollments.startsOn}, current_date)`,
          endedBy: access.user.id,
          endReason: `Transferred to ${dest.name}`,
        })
        .where(and(eq(studentEnrollments.studentId, s.id), eq(studentEnrollments.status, "ACTIVE")))
        .returning({ id: studentEnrollments.id });
      // 2. Move the student: same record, number and history.
      await tx.update(students).set({ branchId: dest.id, updatedAt: sql`now()` }).where(eq(students.id, s.id));
      // 3. Optional destination class.
      const [opened] = place
        ? await tx
            .insert(studentEnrollments)
            .values({ studentId: s.id, branchId: dest.id, classSectionId: place.classId, termId: place.termId, startsOn: place.startsOn, createdBy: access.user.id })
            .returning({ id: studentEnrollments.id })
        : [];
      await tx
        .update(studentTransfers)
        .set({
          status: "COMPLETED",
          decisionBy: access.user.id,
          decisionAt: sql`now()`,
          decisionReason: note,
          completedAt: sql`now()`,
          fromEnrollmentId: closed?.id ?? null,
          toEnrollmentId: opened?.id ?? null,
        })
        .where(eq(studentTransfers.id, transferId));
      await recordAudit(
        {
          action: "student.transferred",
          entityType: "student",
          entityId: s.id,
          branchId: dest.id,
          actorUserId: access.user.id,
          metadata: { transferId, from: fromName, fromBranchId: t.fromBranchId, to: dest.name, reason: note, class: place?.className ?? null },
        },
        tx,
      );
      return { ok: true } as const;
    });
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") return fail("The student's class changed at the same time. Reload and try again.");
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Queries                                                            */
/* ------------------------------------------------------------------ */

export type TransferRow = {
  id: string;
  status: TransferStatus;
  reason: string;
  requestedAt: Date;
  requestedByName: string | null;
  decisionAt: Date | null;
  decisionByName: string | null;
  decisionReason: string | null;
  studentId: string;
  studentNumber: string;
  studentName: string;
  /** The branch that owns the student now. */
  studentBranchId: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
};

const fromB = aliasedTable(branches, "from_b");
const toB = aliasedTable(branches, "to_b");

function transferQuery() {
  return db
    .select({
      id: studentTransfers.id,
      status: studentTransfers.status,
      reason: studentTransfers.reason,
      requestedAt: studentTransfers.requestedAt,
      requestedByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${studentTransfers.requestedBy})`,
      decisionAt: studentTransfers.decisionAt,
      decisionByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${studentTransfers.decisionBy})`,
      decisionReason: studentTransfers.decisionReason,
      studentId: students.id,
      studentNumber: students.studentNumber,
      studentBranchId: students.branchId,
      studentName: sql<string>`${students.firstName} || ' ' || ${students.lastName}`,
      fromBranchId: studentTransfers.fromBranchId,
      fromBranchName: fromB.name,
      toBranchId: studentTransfers.toBranchId,
      toBranchName: toB.name,
    })
    .from(studentTransfers)
    .innerJoin(students, eq(students.id, studentTransfers.studentId))
    .innerJoin(fromB, eq(fromB.id, studentTransfers.fromBranchId))
    .innerJoin(toB, eq(toB.id, studentTransfers.toBranchId));
}

export const TRANSFER_PAGE = 50;

/** The transfers page: waiting requests first, then the most recent decisions. */
export async function listTransfers(access: Access, f: { status?: TransferStatus } = {}): Promise<TransferRow[]> {
  return transferQuery()
    .where(and(transferFilter(access), f.status ? eq(studentTransfers.status, f.status) : undefined))
    .orderBy(sql`case when ${studentTransfers.status} = 'PENDING' then 0 else 1 end`, desc(studentTransfers.requestedAt))
    .limit(TRANSFER_PAGE);
}

/** One student's transfers, newest first (ST-08). Caller has checked the student is visible. */
export async function getStudentTransfers(studentId: string): Promise<TransferRow[]> {
  return transferQuery().where(eq(studentTransfers.studentId, studentId)).orderBy(desc(studentTransfers.requestedAt)).limit(20);
}

/** Waiting transfers for the Main Center approval queue. */
export async function listPendingTransfers(access: Access, limit = 6): Promise<{ total: number; items: TransferRow[] } | null> {
  if (!canApproveTransfers(access) && !canRejectTransfers(access)) return null;
  const [items, [count]] = await Promise.all([
    transferQuery().where(eq(studentTransfers.status, "PENDING")).orderBy(asc(studentTransfers.requestedAt)).limit(limit),
    db.select({ n: sql<number>`count(*)::int` }).from(studentTransfers).where(eq(studentTransfers.status, "PENDING")),
  ]);
  return { total: count?.n ?? 0, items };
}

/** Active branches a student can move to (every active branch but their own). */
export async function listTransferDestinations(fromBranchId: string) {
  return db
    .select({ id: branches.id, code: branches.code, name: branches.name })
    .from(branches)
    .where(and(eq(branches.status, "ACTIVE"), sql`${branches.id} <> ${fromBranchId}`))
    .orderBy(asc(branches.name))
    .limit(500);
}
