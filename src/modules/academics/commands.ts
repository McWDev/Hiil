import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/src/shared/db/client";
import { academicYears, branches, classSections, programs, studentEnrollments, terms } from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { can, type Access } from "@/src/modules/identity/rbac/policy";
import {
  PROGRAM_CODE_PATTERN,
  YEAR_ACTIONS,
  canManageCalendar,
  canManageClasses,
  rangeWithin,
  rangesOverlap,
  type YearAction,
} from "./rules";

/**
 * Academic setup use cases: academic years and terms, programs (institution-wide,
 * Main Center) and class sections (per branch). Each re-checks permission and state
 * inside a transaction and audits in the same transaction.
 */

export type AcademicFieldErrors = Partial<Record<string, string[]>>;
export type AcademicResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error?: string; fieldErrors?: AcademicFieldErrors };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const fail = (error: string) => ({ ok: false as const, error });
const fieldFail = (field: string, message: string) => ({ ok: false as const, fieldErrors: { [field]: [message] } });
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const unique = (e: unknown) => (e as { cause?: { code?: string } }).cause?.code === "23505";
const CALENDAR_ONLY = "Only Main Center can change the academic calendar and programs.";

const day = z.iso.date({ error: "Use a valid date." });
const RangeSchema = z
  .object({
    name: z.string().trim().min(2, { error: "Enter a name." }).max(80, { error: "Too long." }),
    startsOn: day,
    endsOn: day,
  })
  .refine((v) => v.endsOn > v.startsOn, { error: "The end must be after the start.", path: ["endsOn"] });
export type RangeInput = z.input<typeof RangeSchema>;

function parse<T extends z.ZodType>(schema: T, input: unknown): { data: z.output<T> } | { errors: AcademicFieldErrors } {
  const r = schema.safeParse(input);
  return r.success ? { data: r.data } : { errors: z.flattenError(r.error).fieldErrors as AcademicFieldErrors };
}

const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });

/* ------------------------------------------------------------------ */
/* Academic years                                                     */
/* ------------------------------------------------------------------ */

/** Serialises calendar changes so overlap checks cannot race. */
const lockCalendar = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(hashtext('hams.academic_calendar'))`);

async function yearConflicts(tx: Tx, range: { startsOn: string; endsOn: string }, exceptId?: string) {
  const others = await tx
    .select({ id: academicYears.id, name: academicYears.name, startsOn: academicYears.startsOn, endsOn: academicYears.endsOn })
    .from(academicYears)
    .where(exceptId ? ne(academicYears.id, exceptId) : undefined);
  return others.find((o) => rangesOverlap(range, o));
}

export async function createAcademicYear(access: Access, input: RangeInput): Promise<AcademicResult<{ yearId: string }>> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  const p = parse(RangeSchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  try {
    return await db.transaction(async (tx) => {
      await lockCalendar(tx);
      const clash = await yearConflicts(tx, p.data);
      if (clash) return fieldFail("startsOn", `Overlaps ${clash.name} (${fmtDay(clash.startsOn)} – ${fmtDay(clash.endsOn)}).`);
      const [y] = await tx.insert(academicYears).values(p.data).returning({ id: academicYears.id });
      await recordAudit(
        { action: "academic_year.created", entityType: "academic_year", entityId: y!.id, actorUserId: access.user.id, metadata: p.data },
        tx,
      );
      return { ok: true, yearId: y!.id } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("name", "An academic year with this name already exists.");
    throw e;
  }
}

export async function updateAcademicYear(access: Access, id: string, input: RangeInput): Promise<AcademicResult> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  const p = parse(RangeSchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  if (!isUuid(id)) return fail("Academic year not found.");
  try {
    return await db.transaction(async (tx) => {
      await lockCalendar(tx);
      const [y] = await tx.select().from(academicYears).where(eq(academicYears.id, id)).for("update");
      if (!y) return fail("Academic year not found.");
      if (y.status === "CLOSED") return fail("A closed year cannot be changed.");
      const clash = await yearConflicts(tx, p.data, id);
      if (clash) return fieldFail("startsOn", `Overlaps ${clash.name}.`);
      const outside = (await tx.select().from(terms).where(eq(terms.academicYearId, id))).filter((t) => !rangeWithin(t, p.data));
      if (outside.length) return fieldFail("startsOn", `Terms would fall outside the year: ${outside.map((t) => t.name).join(", ")}.`);
      await tx.update(academicYears).set(p.data).where(eq(academicYears.id, id));
      await recordAudit(
        {
          action: "academic_year.updated",
          entityType: "academic_year",
          entityId: id,
          actorUserId: access.user.id,
          metadata: { before: { name: y.name, startsOn: y.startsOn, endsOn: y.endsOn }, after: p.data },
        },
        tx,
      );
      return { ok: true } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("name", "An academic year with this name already exists.");
    throw e;
  }
}

export async function changeYearStatus(access: Access, id: string, action: YearAction): Promise<AcademicResult> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  const t = YEAR_ACTIONS[action];
  if (!t || !isUuid(id)) return fail("Unknown action.");
  try {
    return await db.transaction(async (tx) => {
      await lockCalendar(tx);
      const [y] = await tx.select().from(academicYears).where(eq(academicYears.id, id)).for("update");
      if (!y) return fail("Academic year not found.");
      if (y.status !== t.from) return fail(`A ${y.status.toLowerCase()} year cannot be ${action === "activate" ? "made current" : "closed"}.`);
      if (action === "activate") {
        const [current] = await tx.select({ name: academicYears.name }).from(academicYears).where(eq(academicYears.status, "ACTIVE"));
        if (current) return fail(`${current.name} is the current year. Close it first.`);
      }
      await tx.update(academicYears).set({ status: t.to }).where(eq(academicYears.id, id));
      await recordAudit(
        {
          action: `academic_year.${action === "activate" ? "activated" : "closed"}`,
          entityType: "academic_year",
          entityId: id,
          actorUserId: access.user.id,
          metadata: { name: y.name, from: y.status, to: t.to },
        },
        tx,
      );
      return { ok: true } as const;
    });
  } catch (e) {
    if (unique(e)) return fail("Another year became current at the same time. Reload and try again.");
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Terms                                                              */
/* ------------------------------------------------------------------ */

async function checkTerm(tx: Tx, yearId: string, range: { startsOn: string; endsOn: string }, exceptId?: string) {
  const [y] = await tx.select().from(academicYears).where(eq(academicYears.id, yearId)).for("update");
  if (!y) return { error: fail("Academic year not found.") };
  if (y.status === "CLOSED") return { error: fail("A closed year cannot be changed.") };
  if (!rangeWithin(range, y)) {
    return { error: fieldFail("startsOn", `A term must fall within ${y.name} (${fmtDay(y.startsOn)} – ${fmtDay(y.endsOn)}).`) };
  }
  const siblings = await tx.select().from(terms).where(and(eq(terms.academicYearId, yearId), exceptId ? ne(terms.id, exceptId) : undefined));
  const clash = siblings.find((s) => rangesOverlap(range, s));
  if (clash) return { error: fieldFail("startsOn", `Overlaps ${clash.name}.`) };
  return { year: y };
}

export async function createTerm(access: Access, yearId: string, input: RangeInput): Promise<AcademicResult<{ termId: string }>> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  const p = parse(RangeSchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  if (!isUuid(yearId)) return fail("Academic year not found.");
  try {
    return await db.transaction(async (tx) => {
      const c = await checkTerm(tx, yearId, p.data);
      if (c.error) return c.error;
      const [t] = await tx.insert(terms).values({ ...p.data, academicYearId: yearId }).returning({ id: terms.id });
      await recordAudit(
        { action: "term.created", entityType: "term", entityId: t!.id, actorUserId: access.user.id, metadata: { ...p.data, year: c.year!.name } },
        tx,
      );
      return { ok: true, termId: t!.id } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("name", "This year already has a term with that name.");
    throw e;
  }
}

export async function updateTerm(access: Access, termId: string, input: RangeInput): Promise<AcademicResult> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  const p = parse(RangeSchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  if (!isUuid(termId)) return fail("Term not found.");
  try {
    return await db.transaction(async (tx) => {
      const [t] = await tx.select().from(terms).where(eq(terms.id, termId));
      if (!t) return fail("Term not found.");
      const c = await checkTerm(tx, t.academicYearId, p.data, termId);
      if (c.error) return c.error;
      await tx.update(terms).set(p.data).where(eq(terms.id, termId));
      await recordAudit(
        {
          action: "term.updated",
          entityType: "term",
          entityId: termId,
          actorUserId: access.user.id,
          metadata: { before: { name: t.name, startsOn: t.startsOn, endsOn: t.endsOn }, after: p.data },
        },
        tx,
      );
      return { ok: true } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("name", "This year already has a term with that name.");
    throw e;
  }
}

export async function deleteTerm(access: Access, termId: string): Promise<AcademicResult> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  if (!isUuid(termId)) return fail("Term not found.");
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(terms).where(eq(terms.id, termId));
    if (!t) return fail("Term not found.");
    const [y] = await tx.select().from(academicYears).where(eq(academicYears.id, t.academicYearId)).for("update");
    if (y?.status === "CLOSED") return fail("A closed year cannot be changed.");
    const [used] = await tx.select({ n: sql<number>`count(*)::int` }).from(studentEnrollments).where(eq(studentEnrollments.termId, termId));
    if (used!.n > 0) return fail(`This term has ${used!.n} enrollment${used!.n === 1 ? "" : "s"} and cannot be removed.`);
    await tx.delete(terms).where(eq(terms.id, termId));
    await recordAudit(
      { action: "term.deleted", entityType: "term", entityId: termId, actorUserId: access.user.id, metadata: { name: t.name, year: y?.name } },
      tx,
    );
    return { ok: true } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Programs                                                           */
/* ------------------------------------------------------------------ */

const ProgramSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(PROGRAM_CODE_PATTERN, { error: "Use 2–40 capital letters, digits or dashes, e.g. SEC or PRI-1." }),
  name: z.string().trim().min(2, { error: "Enter a name." }).max(160, { error: "Too long." }),
});
export type ProgramInput = z.input<typeof ProgramSchema>;

export async function createProgram(access: Access, input: ProgramInput): Promise<AcademicResult<{ programId: string }>> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  const p = parse(ProgramSchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  try {
    return await db.transaction(async (tx) => {
      const [pr] = await tx.insert(programs).values(p.data).returning({ id: programs.id });
      await recordAudit(
        { action: "program.created", entityType: "program", entityId: pr!.id, actorUserId: access.user.id, metadata: p.data },
        tx,
      );
      return { ok: true, programId: pr!.id } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("code", "A program with this code already exists.");
    throw e;
  }
}

export async function updateProgram(access: Access, id: string, input: { name: string; isActive: boolean }): Promise<AcademicResult> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  const p = parse(ProgramSchema.pick({ name: true }), { name: input.name });
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  if (!isUuid(id)) return fail("Program not found.");
  return db.transaction(async (tx) => {
    const [pr] = await tx.select().from(programs).where(eq(programs.id, id)).for("update");
    if (!pr) return fail("Program not found.");
    if (pr.name === p.data.name && pr.isActive === input.isActive) return { ok: true } as const;
    await tx.update(programs).set({ name: p.data.name, isActive: input.isActive }).where(eq(programs.id, id));
    await recordAudit(
      {
        action: "program.updated",
        entityType: "program",
        entityId: id,
        actorUserId: access.user.id,
        metadata: { before: { name: pr.name, isActive: pr.isActive }, after: { name: p.data.name, isActive: input.isActive } },
      },
      tx,
    );
    return { ok: true } as const;
  });
}

/* ------------------------------------------------------------------ */
/* Class sections (per branch)                                        */
/* ------------------------------------------------------------------ */

const capacity = z
  .union([z.literal(""), z.coerce.number({ error: "Enter a number." }).int({ error: "Use a whole number." }).min(1, { error: "At least 1." }).max(1000, { error: "At most 1000." })])
  .transform((v) => (v === "" ? null : v));

const ClassSchema = z.object({
  name: z.string().trim().min(1, { error: "Enter the class name." }).max(120, { error: "Too long." }),
  programId: z.union([z.literal(""), z.uuid({ error: "Choose a program." })]).transform((v) => v || null),
  capacity,
});
export type ClassInput = z.input<typeof ClassSchema>;

async function checkProgram(tx: Tx, programId: string | null, keep?: string | null) {
  if (!programId) return null;
  const [pr] = await tx.select().from(programs).where(eq(programs.id, programId));
  if (!pr) return "Choose a program.";
  // An inactive program may stay on an existing class, but new classes need an active one.
  if (!pr.isActive && programId !== keep) return "This program is no longer offered.";
  return null;
}

const NO_CLASS = "This class does not exist or is outside your access.";

export async function createClassSection(
  access: Access,
  input: ClassInput & { branchId: string; academicYearId: string },
): Promise<AcademicResult<{ classId: string }>> {
  const p = parse(ClassSchema, input);
  const errors: AcademicFieldErrors = "errors" in p ? { ...p.errors } : {};
  if (!isUuid(input.branchId)) errors.branchId = ["Choose the branch."];
  if (!isUuid(input.academicYearId)) errors.academicYearId = ["Choose the academic year."];
  if ("errors" in p || Object.keys(errors).length) return { ok: false, fieldErrors: errors };
  try {
    return await db.transaction(async (tx) => {
      const [b] = await tx.select().from(branches).where(eq(branches.id, input.branchId)).for("share");
      if (!b || !canManageClasses(access, b)) return fieldFail("branchId", "You cannot add classes to this branch. It must be active and one of yours.");
      const [y] = await tx.select().from(academicYears).where(eq(academicYears.id, input.academicYearId)).for("share");
      if (!y) return fieldFail("academicYearId", "Choose the academic year.");
      if (y.status === "CLOSED") return fieldFail("academicYearId", "This year is closed.");
      const programError = await checkProgram(tx, p.data.programId);
      if (programError) return fieldFail("programId", programError);
      const [c] = await tx
        .insert(classSections)
        .values({ ...p.data, branchId: b.id, academicYearId: y.id })
        .returning({ id: classSections.id });
      await recordAudit(
        {
          action: "class.created",
          entityType: "class_section",
          entityId: c!.id,
          branchId: b.id,
          actorUserId: access.user.id,
          metadata: { name: p.data.name, year: y.name, capacity: p.data.capacity },
        },
        tx,
      );
      return { ok: true, classId: c!.id } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("name", "This branch already has a class with that name in that year.");
    throw e;
  }
}

/** Locks a class with its branch and year and checks the actor may change it. */
async function lockClass(tx: Tx, access: Access, id: string) {
  const [row] = await tx
    .select({ cls: classSections, branchStatus: branches.status, yearStatus: academicYears.status })
    .from(classSections)
    .innerJoin(branches, eq(branches.id, classSections.branchId))
    .innerJoin(academicYears, eq(academicYears.id, classSections.academicYearId))
    .where(eq(classSections.id, id))
    .for("update", { of: classSections });
  if (!row || !can(access, "academics.view", row.cls.branchId)) return { error: NO_CLASS } as const;
  if (!canManageClasses(access, { id: row.cls.branchId, status: row.branchStatus })) {
    return { error: row.branchStatus !== "ACTIVE" ? "The branch is not active, so its classes are read-only." : "You cannot change this class." } as const;
  }
  if (row.yearStatus === "CLOSED") return { error: "This class belongs to a closed year." } as const;
  return { cls: row.cls } as const;
}

const enrolledCount = async (tx: Tx, classId: string, onlyActive = true) =>
  (
    await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(studentEnrollments)
      .where(and(eq(studentEnrollments.classSectionId, classId), onlyActive ? eq(studentEnrollments.status, "ACTIVE") : undefined))
  )[0]!.n;

export async function updateClassSection(access: Access, id: string, input: ClassInput): Promise<AcademicResult> {
  const p = parse(ClassSchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  if (!isUuid(id)) return fail(NO_CLASS);
  try {
    return await db.transaction(async (tx) => {
      const locked = await lockClass(tx, access, id);
      if ("error" in locked) return fail(locked.error!);
      const c = locked.cls;
      const programError = await checkProgram(tx, p.data.programId, c.programId);
      if (programError) return fieldFail("programId", programError);
      if (p.data.capacity !== null) {
        const n = await enrolledCount(tx, id);
        if (p.data.capacity < n) return fieldFail("capacity", `${n} students are already enrolled.`);
      }
      const before = { name: c.name, programId: c.programId, capacity: c.capacity };
      const changed = (Object.keys(before) as (keyof typeof before)[]).filter((k) => before[k] !== p.data[k]);
      if (changed.length === 0) return { ok: true } as const;
      await tx.update(classSections).set(p.data).where(eq(classSections.id, id));
      await recordAudit(
        {
          action: "class.updated",
          entityType: "class_section",
          entityId: id,
          branchId: c.branchId,
          actorUserId: access.user.id,
          metadata: { before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, p.data[k]])) },
        },
        tx,
      );
      return { ok: true } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("name", "This branch already has a class with that name in that year.");
    throw e;
  }
}

export async function deleteClassSection(access: Access, id: string): Promise<AcademicResult> {
  if (!isUuid(id)) return fail(NO_CLASS);
  return db.transaction(async (tx) => {
    const locked = await lockClass(tx, access, id);
    if ("error" in locked) return fail(locked.error!);
    const n = await enrolledCount(tx, id, false);
    if (n > 0) return fail(`This class has ${n} enrollment record${n === 1 ? "" : "s"} and cannot be removed.`);
    await tx.delete(classSections).where(eq(classSections.id, id));
    await recordAudit(
      {
        action: "class.deleted",
        entityType: "class_section",
        entityId: id,
        branchId: locked.cls.branchId,
        actorUserId: access.user.id,
        metadata: { name: locked.cls.name },
      },
      tx,
    );
    return { ok: true } as const;
  });
}
