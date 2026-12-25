import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import {
  academicYears,
  branches,
  classCourses,
  classSections,
  courses,
  studentEnrollments,
  terms,
  type AcademicYearStatus,
  type BranchStatus,
} from "@/src/shared/db/schema";
import { scopeFor, type Access } from "@/src/modules/identity/rbac/policy";
import { canManageClasses } from "./rules";

/**
 * Read side of academic setup. The calendar and courses are institution-wide
 * (anyone with academics.view sees them); classes are scoped to branches.
 */

export type TermRow = { id: string; name: string; startsOn: string; endsOn: string; enrollments: number };
export type YearRow = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  status: AcademicYearStatus;
  terms: TermRow[];
  classes: number;
};

export async function listAcademicYears(): Promise<YearRow[]> {
  const [years, termRows, classCounts] = await Promise.all([
    db.select().from(academicYears).orderBy(desc(academicYears.startsOn)).limit(100),
    db
      .select({
        id: terms.id,
        yearId: terms.academicYearId,
        name: terms.name,
        startsOn: terms.startsOn,
        endsOn: terms.endsOn,
        // Qualified by hand: a bare "id" would resolve to the enrollment's own id.
        enrollments: sql<number>`(select count(*)::int from ${studentEnrollments} e where e.term_id = "terms"."id")`,
      })
      .from(terms)
      .orderBy(asc(terms.startsOn)),
    db
      .select({ yearId: classSections.academicYearId, n: sql<number>`count(*)::int` })
      .from(classSections)
      .groupBy(classSections.academicYearId),
  ]);
  return years.map((y) => ({
    ...y,
    terms: termRows
      .filter((t) => t.yearId === y.id)
      .map((t) => ({ id: t.id, name: t.name, startsOn: t.startsOn, endsOn: t.endsOn, enrollments: t.enrollments })),
    classes: classCounts.find((c) => c.yearId === y.id)?.n ?? 0,
  }));
}

export type CourseRow = { id: string; code: string; name: string; description: string | null; isActive: boolean; classes: number };

export async function listCourses(opts: { activeOnly?: boolean } = {}): Promise<CourseRow[]> {
  return db
    .select({
      id: courses.id,
      code: courses.code,
      name: courses.name,
      description: courses.description,
      isActive: courses.isActive,
      classes: sql<number>`(select count(*)::int from ${classCourses} cc where cc.course_id = "courses"."id")`,
    })
    .from(courses)
    .where(opts.activeOnly ? eq(courses.isActive, true) : undefined)
    .orderBy(asc(courses.code))
    .limit(1000);
}

/** The courses taught in one class, by code. */
export async function getClassCourses(classId: string) {
  return db
    .select({ id: courses.id, code: courses.code, name: courses.name, isActive: courses.isActive })
    .from(classCourses)
    .innerJoin(courses, eq(courses.id, classCourses.courseId))
    .where(eq(classCourses.classSectionId, classId))
    .orderBy(asc(courses.code));
}

export type ClassBranch = { id: string; code: string; name: string; status: BranchStatus };

/** Branches whose classes the viewer may see (academics.view). */
export async function listClassBranches(access: Access): Promise<ClassBranch[]> {
  const scope = scopeFor(access, "academics.view");
  if (scope !== "all" && scope.length === 0) return [];
  return db
    .select({ id: branches.id, code: branches.code, name: branches.name, status: branches.status })
    .from(branches)
    .where(scope === "all" ? inArray(branches.status, ["ACTIVE", "SUSPENDED"]) : inArray(branches.id, [...scope]))
    .orderBy(asc(branches.name))
    .limit(500);
}

export type ClassRow = {
  id: string;
  name: string;
  capacity: number | null;
  branchId: string;
  branchName: string;
  branchCode: string;
  branchStatus: BranchStatus;
  yearId: string;
  yearName: string;
  yearStatus: AcademicYearStatus;
  courses: number;
  enrolled: number;
  /** The viewer may edit or remove it (active branch, open year, academics.manage there). */
  canManage: boolean;
};

export async function listClassSections(
  access: Access,
  f: { branchId?: string; yearId?: string } = {},
): Promise<ClassRow[]> {
  const scope = scopeFor(access, "academics.view");
  if (scope !== "all" && scope.length === 0) return [];
  const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);
  const rows = await db
    .select({
      id: classSections.id,
      name: classSections.name,
      capacity: classSections.capacity,
      branchId: branches.id,
      branchName: branches.name,
      branchCode: branches.code,
      branchStatus: branches.status,
      yearId: academicYears.id,
      yearName: academicYears.name,
      yearStatus: academicYears.status,
      courses: sql<number>`(select count(*)::int from ${classCourses} cc where cc.class_section_id = "class_sections"."id")`,
      enrolled: sql<number>`(select count(*)::int from ${studentEnrollments} e where e.class_section_id = "class_sections"."id" and e.status = 'ACTIVE')`,
    })
    .from(classSections)
    .innerJoin(branches, eq(branches.id, classSections.branchId))
    .innerJoin(academicYears, eq(academicYears.id, classSections.academicYearId))
    .where(
      and(
        scope === "all" ? undefined : inArray(classSections.branchId, [...scope]),
        uuid(f.branchId) ? eq(classSections.branchId, uuid(f.branchId)!) : undefined,
        uuid(f.yearId) ? eq(classSections.academicYearId, uuid(f.yearId)!) : undefined,
      ),
    )
    .orderBy(desc(academicYears.startsOn), asc(branches.name), asc(classSections.name))
    .limit(1000);
  return rows.map((r) => ({
    ...r,
    canManage: r.yearStatus !== "CLOSED" && canManageClasses(access, { id: r.branchId, status: r.branchStatus }),
  }));
}
