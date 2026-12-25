import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/src/shared/db/client";
import { branches, studentPhotos, students, type StudentStatus } from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { can, canOperate, type Access } from "@/src/modules/identity/rbac/policy";
import { closeActiveEnrollment } from "@/src/modules/academics/enrollments";
import { canViewStudent } from "./queries";
import { cancelOpenTransfer } from "./transfers";
import { BLOOD_TYPES, EDUCATION_LEVELS, GENDERS, ORPHAN_STATUSES, STATUS_ACTION, STUDENT_ID_INPUT, canChangeStatus, matchKey } from "./rules";
import type { Photo } from "./photo";

/**
 * Student use cases (ST-01..ST-04, WORKFLOWS §3). Each re-checks permission, the
 * branch status (only Active branches operate) and state inside a transaction, and
 * audits in the same transaction. Audit metadata names the changed fields but
 * never copies personal values (RBAC_SECURITY §8–9).
 */

type Field =
  | "branchId"
  | "studentNumber"
  | "fullName"
  | "dateOfBirth"
  | "placeOfBirth"
  | "bloodType"
  | "educationLevel"
  | "orphanStatus"
  | "previousSchool"
  | "photo"
  | "gender"
  | "phone"
  | "email"
  | "address"
  | "guardianName"
  | "guardianRelationship"
  | "guardianPhone"
  | "admissionDate"
  | "reason";
export type StudentFieldErrors = Partial<Record<Field, string[]>>;
export type StudentResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error?: string; fieldErrors?: StudentFieldErrors; duplicate?: DuplicateWarning };

/** A possible duplicate (same name and date of birth). Only shows numbers the actor may see. */
export type DuplicateWarning = { count: number; inThisBranch: boolean; visibleNumbers: string[] };

const fail = (error: string) => ({ ok: false as const, error });
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Is the Student ID already used (ignoring case) by another student? */
async function idTaken(tx: Tx, studentNumber: string, exceptId?: string) {
  const [row] = await tx
    .select({ id: students.id })
    .from(students)
    .where(and(sql`lower(${students.studentNumber}) = ${studentNumber.toLowerCase()}`, exceptId ? ne(students.id, exceptId) : undefined))
    .limit(1);
  return !!row;
}
const idTakenError = { ok: false as const, fieldErrors: { studentNumber: ["This Student ID is already used by another student."] } };
const NOT_FOUND = "This student does not exist or is outside your access.";
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

const spaces = (v: string) => v.replace(/\s+/g, " ");
const optional = (max: number) =>
  z.string().trim().max(max, { error: "Too long." }).transform((v) => v || null);
const phone = (required: boolean) => {
  const base = z
    .string()
    .trim()
    .max(40, { error: "Too long." })
    .regex(/^[0-9+()\-\s]*$/, { error: "Use digits, spaces and + ( ) - only." });
  return required
    ? base.refine((v) => v.replace(/\D/g, "").length >= 6, { error: "Enter a phone number." })
    : base.transform((v) => v || null);
};
const isoDate = z.iso.date({ error: "Use a valid date." });
/** An optional choice from a fixed list ("" = not recorded). */
const choice = <T extends readonly [string, ...string[]]>(values: T, error: string) =>
  z.union([z.literal(""), z.enum(values, { error })]).transform((v) => (v || null) as T[number] | null);

export const ProfileSchema = z.object({
  studentNumber: z
    .string()
    .trim()
    .min(1, { error: "Enter the Student ID." })
    .max(40, { error: "Too long (40 characters at most)." })
    .regex(STUDENT_ID_INPUT, { error: "Use letters, digits, - and / only (no spaces)." }),
  fullName: z
    .string()
    .trim()
    .transform(spaces)
    .pipe(
      z
        .string()
        .min(1, { error: "Enter the student's full name." })
        .max(200, { error: "Too long." })
        .refine((v) => v.includes(" "), { error: "Enter at least two names (e.g. first name and father's name)." }),
    ),
  dateOfBirth: isoDate.refine(
    (d) => d < new Date().toISOString().slice(0, 10) && d > "1900-01-01",
    { error: "Enter a date of birth in the past." },
  ),
  placeOfBirth: optional(120),
  gender: z.enum(GENDERS, { error: "Choose a gender." }),
  bloodType: choice(BLOOD_TYPES, "Choose a blood type from the list."),
  educationLevel: choice(EDUCATION_LEVELS, "Choose an education level from the list."),
  orphanStatus: choice(ORPHAN_STATUSES, "Choose an orphan status from the list."),
  previousSchool: optional(200),
  phone: phone(false),
  email: z
    .union([z.literal(""), z.email({ error: "Enter a valid email address." }).max(255)])
    .transform((v) => (v ? v.toLowerCase() : null)),
  address: optional(500),
  // WORKFLOWS §3: identity and guardian fields are required at admission.
  guardianName: z.string().trim().min(2, { error: "Enter the guardian's name." }).max(180, { error: "Too long." }),
  guardianRelationship: optional(60),
  guardianPhone: phone(true),
  admissionDate: z.union([z.literal(""), isoDate]).transform((v) => v || null),
});
export type ProfileInput = z.input<typeof ProfileSchema>;

/* ------------------------------------------------------------------ */
/* Register (ST-01, ST-02; WORKFLOWS §3)                              */
/* ------------------------------------------------------------------ */

export async function registerStudent(
  access: Access,
  input: ProfileInput & { branchId: string },
  opts: { confirmDuplicate?: boolean; photo?: Photo | null } = {},
): Promise<StudentResult<{ studentId: string; studentNumber: string }>> {
  const parsed = ProfileSchema.safeParse(input);
  const fieldErrors: StudentFieldErrors = parsed.success ? {} : z.flattenError(parsed.error).fieldErrors;
  if (!isUuid(input.branchId)) fieldErrors.branchId = ["Choose the branch."];
  if (!parsed.success || fieldErrors.branchId) return { ok: false, fieldErrors };
  const data = parsed.data;

  try {
    return await db.transaction(async (tx) => {
      // Lock the branch so it cannot be suspended halfway through the registration.
      const [b] = await tx.select().from(branches).where(eq(branches.id, input.branchId)).for("share");
      if (!b || !canOperate(access, "students.create", b.id, b.status)) {
        return { ok: false, fieldErrors: { branchId: ["You cannot register students in this branch. It must be active and one of yours."] } } as const;
      }

      // ST-02: the Student ID is entered by staff and must be unique institution-wide.
      if (await idTaken(tx, data.studentNumber)) return idTakenError;

      // WORKFLOWS §3.3: possible duplicate = same name and date of birth anywhere in the institution.
      const dups = await tx
        .select({ number: students.studentNumber, branchId: students.branchId })
        .from(students)
        .where(
          and(sql`lower(${students.fullName}) = ${matchKey(data.fullName)}`, eq(students.dateOfBirth, data.dateOfBirth)),
        )
        .limit(20);
      if (dups.length && !opts.confirmDuplicate) {
        return {
          ok: false,
          duplicate: {
            count: dups.length,
            inThisBranch: dups.some((d) => d.branchId === b.id),
            visibleNumbers: dups.filter((d) => canViewStudent(access, d)).map((d) => d.number),
          },
        } as const;
      }

      const [s] = await tx
        .insert(students)
        .values({
          ...data,
          branchId: b.id,
          createdBy: access.user.id,
        })
        .returning({ id: students.id, studentNumber: students.studentNumber });
      if (opts.photo) await savePhoto(tx, s!.id, opts.photo);
      await recordAudit(
        {
          action: "student.registered",
          entityType: "student",
          entityId: s!.id,
          branchId: b.id,
          actorUserId: access.user.id,
          metadata: { studentNumber: s!.studentNumber, duplicateConfirmed: dups.length > 0, ...(opts.photo ? { photo: true } : {}) },
        },
        tx,
      );
      return { ok: true, studentId: s!.id, studentNumber: s!.studentNumber } as const;
    });
  } catch (e) {
    // Two people saved the same Student ID at the same moment.
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") return idTakenError;
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Update profile (ST-03)                                             */
/* ------------------------------------------------------------------ */

const PROFILE_FIELDS = Object.keys(ProfileSchema.shape) as (keyof ProfileInput)[];

/** Locks the student and checks the actor may change it (branch must be Active). */
async function lockForUpdate(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], access: Access, id: string) {
  const [row] = await tx
    .select({ student: students, branchStatus: branches.status })
    .from(students)
    .innerJoin(branches, eq(branches.id, students.branchId))
    .where(eq(students.id, id))
    .for("update", { of: students });
  if (!row || !canViewStudent(access, row.student)) return { error: NOT_FOUND } as const;
  if (!canOperate(access, "students.update", row.student.branchId, row.branchStatus)) {
    return {
      error:
        row.branchStatus !== "ACTIVE" && can(access, "students.update", row.student.branchId)
          ? "The branch is not active, so its student records are read-only."
          : "You cannot change this student's record.",
    } as const;
  }
  return { student: row.student } as const;
}

async function savePhoto(tx: Tx, studentId: string, photo: Photo) {
  const row = { contentType: photo.contentType, data: photo.data, sizeBytes: photo.data.length, updatedAt: sql`now()` };
  await tx.insert(studentPhotos).values({ studentId, ...row }).onConflictDoUpdate({ target: studentPhotos.studentId, set: row });
}

export async function updateStudent(
  access: Access,
  id: string,
  input: ProfileInput,
  /** photo: a new photo; removePhoto: delete the current one. */
  opts: { photo?: Photo | null; removePhoto?: boolean } = {},
): Promise<StudentResult<{ changed: boolean }>> {
  const parsed = ProfileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: z.flattenError(parsed.error).fieldErrors };
  if (!isUuid(id)) return fail(NOT_FOUND);

  try {
    return await db.transaction(async (tx) => {
      const locked = await lockForUpdate(tx, access, id);
      if ("error" in locked) return fail(locked.error!);
      const s = locked.student;
      const changed: string[] = PROFILE_FIELDS.filter((k) => s[k] !== parsed.data[k]);
      if (changed.includes("studentNumber") && (await idTaken(tx, parsed.data.studentNumber, id))) return idTakenError;
      if (opts.photo) {
        await savePhoto(tx, id, opts.photo);
        changed.push("photo");
      } else if (opts.removePhoto) {
        const gone = await tx.delete(studentPhotos).where(eq(studentPhotos.studentId, id)).returning({ id: studentPhotos.studentId });
        if (gone.length) changed.push("photo");
      }
      if (changed.length === 0) return { ok: true, changed: false } as const;

      // The owning branch is deliberately not editable (ST-07): it changes only by transfer.
      await tx.update(students).set({ ...parsed.data, updatedAt: sql`now()` }).where(eq(students.id, id));
      await recordAudit(
        {
          action: "student.updated",
          entityType: "student",
          entityId: id,
          branchId: s.branchId,
          actorUserId: access.user.id,
          metadata: { fields: changed },
        },
        tx,
      );
      return { ok: true, changed: true } as const;
    });
  } catch (e) {
    // Two people saved the same Student ID at the same moment.
    if ((e as { cause?: { code?: string } }).cause?.code === "23505") return idTakenError;
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Status (ST-04)                                                     */
/* ------------------------------------------------------------------ */

export async function changeStudentStatus(
  access: Access,
  id: string,
  to: StudentStatus,
  reason: string,
): Promise<StudentResult<{ status: StudentStatus }>> {
  const note = reason.trim().slice(0, 1000);
  if (!(to in STATUS_ACTION)) return fail("Unknown status.");
  if (!note) return { ok: false, fieldErrors: { reason: ["Please give a reason."] } };
  if (!isUuid(id)) return fail(NOT_FOUND);

  return db.transaction(async (tx) => {
    const locked = await lockForUpdate(tx, access, id);
    if ("error" in locked) return fail(locked.error!);
    const s = locked.student;
    if (!canChangeStatus(s.status, to)) {
      return fail(
        to === "TRANSFERRED"
          ? "Transfers go through the transfer workflow."
          : `A ${s.status.toLowerCase()} student cannot be marked ${to.toLowerCase()}.`,
      );
    }
    await tx
      .update(students)
      .set({ status: to, updatedAt: sql`now()` })
      .where(and(eq(students.id, id), ne(students.status, to)));
    // A student who stops being active leaves their class (history is kept).
    const ended = to === "ACTIVE" ? [] : await closeActiveEnrollment(tx, id, access.user.id, `Student ${to.toLowerCase()}`);
    const withdrawn = to === "ACTIVE" ? [] : await cancelOpenTransfer(tx, id, access.user.id, `Student ${to.toLowerCase()}`);
    await recordAudit(
      {
        action: "student.status_changed",
        entityType: "student",
        entityId: id,
        branchId: s.branchId,
        actorUserId: access.user.id,
        metadata: { from: s.status, to, reason: note, ...(ended.length ? { enrollmentEnded: ended[0]!.id } : {}), ...(withdrawn.length ? { transferWithdrawn: withdrawn[0]!.id } : {}) },
      },
      tx,
    );
    return { ok: true, status: to } as const;
  });
}
