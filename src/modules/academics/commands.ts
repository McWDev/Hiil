import "server-only";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/src/shared/db/client";
import { academicYears, branches, classCourses, classSections, courses, studentEnrollments, terms } from "@/src/shared/db/schema";
import { recordAudit } from "@/src/shared/audit/audit";
import { can, type Access } from "@/src/modules/identity/rbac/policy";
import {
  COURSE_CODE_PATTERN,
  YEAR_ACTIONS,
  canManageCalendar,
  canManageClasses,
  rangeWithin,
  rangesOverlap,
  type YearAction,
} from "./rules";

/**
 * Academic setup use cases: academic years and terms, teaching courses (institution-wide,
 * Main Center) and class sections with their courses (per branch). Each re-checks permission and state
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
const CALENDAR_ONLY = "Only Main Center can change the academic calendar and courses.";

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
/* Courses                                                            */
/* ------------------------------------------------------------------ */

const description = z
  .string()
  .trim()
  .max(500, { error: "Keep it under 500 characters." })
  .transform((v) => v || null);
const CourseSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(COURSE_CODE_PATTERN, { error: "Use 2–40 capital letters, digits or dashes, e.g. MATH or ENG-101." }),
  name: z.string().trim().min(2, { error: "Enter a name." }).max(160, { error: "Too long." }),
  description,
});
export type CourseInput = z.input<typeof CourseSchema>;
const CourseUpdateSchema = CourseSchema.pick({ name: true, description: true }).extend({ isActive: z.boolean() });
export type CourseUpdateInput = z.input<typeof CourseUpdateSchema>;

export async function createCourse(access: Access, input: CourseInput): Promise<AcademicResult<{ courseId: string }>> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  const p = parse(CourseSchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  try {
    return await db.transaction(async (tx) => {
      const [c] = await tx.insert(courses).values(p.data).returning({ id: courses.id });
      await recordAudit(
        { action: "course.created", entityType: "course", entityId: c!.id, actorUserId: access.user.id, metadata: { code: p.data.code, name: p.data.name } },
        tx,
      );
      return { ok: true, courseId: c!.id } as const;
    });
  } catch (e) {
    if (unique(e)) return fieldFail("code", "A course with this code already exists.");
    throw e;
  }
}

export async function updateCourse(access: Access, id: string, input: CourseUpdateInput): Promise<AcademicResult> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  const p = parse(CourseUpdateSchema, input);
  if ("errors" in p) return { ok: false, fieldErrors: p.errors };
  if (!isUuid(id)) return fail("Course not found.");
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(courses).where(eq(courses.id, id)).for("update");
    if (!c) return fail("Course not found.");
    const before = { name: c.name, description: c.description, isActive: c.isActive };
    const changed = (Object.keys(before) as (keyof typeof before)[]).filter((k) => before[k] !== p.data[k]);
    if (changed.length === 0) return { ok: true } as const;
    await tx.update(courses).set(p.data).where(eq(courses.id, id));
    await recordAudit(
      {
        action: "course.updated",
        entityType: "course",
        entityId: id,
        actorUserId: access.user.id,
        // Field names only for the description; name and offered flag are not personal data.
        metadata: {
          code: c.code,
          changed,
          before: { name: before.name, isActive: before.isActive },
          after: { name: p.data.name, isActive: p.data.isActive },
        },
      },
      tx,
    );
    return { ok: true } as const;
  });
}

/** Removes a course added by mistake. A course taught in any class must be marked "not offered" instead. */
export async function deleteCourse(access: Access, id: string): Promise<AcademicResult> {
  if (!canManageCalendar(access)) return fail(CALENDAR_ONLY);
  if (!isUuid(id)) return fail("Course not found.");
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(courses).where(eq(courses.id, id)).for("update");
    if (!c) return fail("Course not found.");
    const [used] = await tx.select({ n: sql<number>`count(*)::int` }).from(classCourses).where(eq(classCourses.courseId, id));
    const n = used?.n ?? 0;
    if (n > 0) return fail(`This course is taught in ${n} class${n === 1 ? "" : "es"}. Mark it as not offered instead.`);
    await tx.delete(courses).where(eq(courses.id, id));
    await recordAudit(
      { action: "course.deleted", entityType: "course", entityId: id, actorUserId: access.user.id, metadata: { code: c.code, name: c.name } },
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
  capacity,
});
export type ClassInput = z.input<typeof ClassSchema>;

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
      if (p.data.capacity !== null) {
        const n = await enrolledCount(tx, id);
        if (p.data.capacity < n) return fieldFail("capacity", `${n} students are already enrolled.`);
      }
      const before = { name: c.name, capacity: c.capacity };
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

/**
 * Sets the courses taught in a class. Courses that are no longer offered may stay on
 * a class that already has them, but cannot be newly added.
 */
export async function setClassCourses(access: Access, classId: string, courseIds: string[]): Promise<AcademicResult<{ added: number; removed: number }>> {
  if (!isUuid(classId)) return fail(NO_CLASS);
  const wanted = [...new Set(courseIds.filter(isUuid))].slice(0, 200);
  return db.transaction(async (tx) => {
    const locked = await lockClass(tx, access, classId);
    if ("error" in locked) return fail(locked.error!);
    const current = await tx
      .select({ courseId: classCourses.courseId, code: courses.code })
      .from(classCourses)
      .innerJoin(courses, eq(courses.id, classCourses.courseId))
      .where(eq(classCourses.classSectionId, classId));
    const have = new Set(current.map((c) => c.courseId));
    const toAdd = wanted.filter((id) => !have.has(id));
    const toRemove = current.filter((c) => !wanted.includes(c.courseId));
    const adding = toAdd.length ? await tx.select({ id: courses.id, code: courses.code, isActive: courses.isActive }).from(courses).where(inArray(courses.id, toAdd)) : [];
    if (adding.length !== toAdd.length) return fail("A chosen course no longer exists. Reload the page and try again.");
    const closed = adding.filter((c) => !c.isActive);
    if (closed.length) return fail(`${closed.map((c) => c.code).join(", ")} is no longer offered.`);
    if (!adding.length && !toRemove.length) return { ok: true, added: 0, removed: 0 } as const;
    if (adding.length) {
      await tx.insert(classCourses).values(adding.map((c) => ({ classSectionId: classId, courseId: c.id, addedBy: access.user.id })));
    }
    if (toRemove.length) {
      await tx
        .delete(classCourses)
        .where(and(eq(classCourses.classSectionId, classId), inArray(classCourses.courseId, toRemove.map((c) => c.courseId))));
    }
    await recordAudit(
      {
        action: "class.courses_changed",
        entityType: "class_section",
        entityId: classId,
        branchId: locked.cls.branchId,
        actorUserId: access.user.id,
        metadata: { name: locked.cls.name, added: adding.map((c) => c.code), removed: toRemove.map((c) => c.code) },
      },
      tx,
    );
    return { ok: true, added: adding.length, removed: toRemove.length } as const;
  });
}
