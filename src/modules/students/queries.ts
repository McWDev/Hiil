import "server-only";
import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/src/shared/db/client";
import { appUsers, auditLogs, branches, studentPhotos, students, type BranchStatus, type StudentStatus } from "@/src/shared/db/schema";
import { can, canOperate, scopeFor, type Access } from "@/src/modules/identity/rbac/policy";
import { STATUS_CHANGES } from "./rules";

/**
 * Student visibility (ST-05, ST-06): institution-wide students.view sees every
 * student; branch roles see the students owned by their assigned branches.
 */
export function studentFilter(access: Access): SQL {
  const scope = scopeFor(access, "students.view");
  if (scope === "all") return sql`true`;
  return scope.length ? inArray(students.branchId, [...scope]) : sql`false`;
}

export const canViewStudent = (access: Access, s: { branchId: string }) => can(access, "students.view", s.branchId);

export type BranchChoice = { id: string; code: string; name: string; status: BranchStatus };

/** Active branches where the viewer may register students (ST-01). */
export async function listRegistrationBranches(access: Access): Promise<BranchChoice[]> {
  const scope = scopeFor(access, "students.create");
  if (scope !== "all" && scope.length === 0) return [];
  return db
    .select({ id: branches.id, code: branches.code, name: branches.name, status: branches.status })
    .from(branches)
    .where(and(eq(branches.status, "ACTIVE"), scope === "all" ? undefined : inArray(branches.id, [...scope])))
    .orderBy(asc(branches.name))
    .limit(500);
}

/** Branches the viewer may filter the student list by. */
export async function listStudentBranches(access: Access): Promise<BranchChoice[]> {
  const scope = scopeFor(access, "students.view");
  if (scope !== "all" && scope.length === 0) return [];
  return db
    .select({ id: branches.id, code: branches.code, name: branches.name, status: branches.status })
    .from(branches)
    .where(
      scope === "all"
        ? inArray(branches.status, ["ACTIVE", "SUSPENDED", "ARCHIVED"])
        : inArray(branches.id, [...scope]),
    )
    .orderBy(asc(branches.name))
    .limit(500);
}

export const PAGE_SIZE = 25;

export type StudentListItem = {
  id: string;
  studentNumber: string;
  fullName: string;
  status: StudentStatus;
  guardianName: string | null;
  guardianPhone: string | null;
  branchId: string;
  branchName: string;
  branchCode: string;
  createdAt: Date;
};

export type StudentFilters = { q?: string; status?: StudentStatus; branchId?: string; page?: number };

export async function listStudents(access: Access, f: StudentFilters = {}): Promise<{ rows: StudentListItem[]; total: number; page: number }> {
  const q = f.q?.trim().slice(0, 100);
  const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const digits = q?.replace(/\D/g, "") ?? "";
  const where = and(
    studentFilter(access),
    f.status ? eq(students.status, f.status) : undefined,
    // A branch outside the viewer's scope simply matches nothing (studentFilter still applies).
    f.branchId && /^[0-9a-f-]{36}$/i.test(f.branchId) ? eq(students.branchId, f.branchId) : undefined,
    like
      ? or(
          ilike(students.studentNumber, `${q!.replace(/[\\%_]/g, (c) => `\\${c}`)}%`),
          ilike(students.fullName, like),
          ilike(students.guardianName, like),
          digits.length >= 4 ? ilike(sql`regexp_replace(coalesce(${students.phone}, ''), '\\D', '', 'g')`, `%${digits}%`) : undefined,
          digits.length >= 4 ? ilike(sql`regexp_replace(coalesce(${students.guardianPhone}, ''), '\\D', '', 'g')`, `%${digits}%`) : undefined,
        )
      : undefined,
  );
  const page = Math.max(1, Math.min(10_000, Math.floor(f.page ?? 1)));
  const [rows, [count]] = await Promise.all([
    db
      .select({
        id: students.id,
        studentNumber: students.studentNumber,
        fullName: students.fullName,
        status: students.status,
        guardianName: students.guardianName,
        guardianPhone: students.guardianPhone,
        branchId: students.branchId,
        branchName: branches.name,
        branchCode: branches.code,
        createdAt: students.createdAt,
      })
      .from(students)
      .innerJoin(branches, eq(branches.id, students.branchId))
      .where(where)
      .orderBy(desc(students.createdAt), desc(students.studentNumber))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ n: sql<number>`count(*)::int` }).from(students).where(where),
  ]);
  return { rows, total: count?.n ?? 0, page };
}

/** Students per status in the viewer's scope (and branch filter), for the tabs. */
export async function countStudentsByStatus(access: Access, branchId?: string): Promise<Partial<Record<StudentStatus, number>>> {
  const rows = await db
    .select({ status: students.status, n: sql<number>`count(*)::int` })
    .from(students)
    .where(and(studentFilter(access), branchId && /^[0-9a-f-]{36}$/i.test(branchId) ? eq(students.branchId, branchId) : undefined))
    .groupBy(students.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

export type StudentDetail = {
  student: typeof students.$inferSelect & { createdByName: string | null };
  /** Set when a photo exists: changes with each new photo (cache-busting). */
  photoVersion: string | null;
  branch: { id: string; code: string; name: string; status: BranchStatus };
  /** May change profile fields (branch must be Active). */
  canUpdate: boolean;
  /** Statuses the viewer may move the student to. */
  statusChanges: StudentStatus[];
  history: { id: string; action: string; occurredAt: Date; actorName: string | null; metadata: unknown }[];
};

export async function getStudentDetail(access: Access, id: string): Promise<StudentDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select({
      student: students,
      createdByName: sql<string | null>`(select full_name from ${appUsers} u where u.id = ${students.createdBy})`,
      photoVersion: sql<string | null>`(select extract(epoch from p.updated_at)::bigint::text from ${studentPhotos} p where p.student_id = "students"."id")`,
      branch: { id: branches.id, code: branches.code, name: branches.name, status: branches.status },
    })
    .from(students)
    .innerJoin(branches, eq(branches.id, students.branchId))
    .where(eq(students.id, id));
  if (!row || !canViewStudent(access, row.student)) return null;

  const canUpdate = canOperate(access, "students.update", row.branch.id, row.branch.status);
  const history = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      occurredAt: auditLogs.occurredAt,
      actorName: sql<string | null>`(select full_name from ${appUsers} a where a.id = ${auditLogs.actorUserId})`,
      metadata: auditLogs.metadata,
    })
    .from(auditLogs)
    .where(and(eq(auditLogs.entityType, "student"), eq(auditLogs.entityId, id)))
    .orderBy(desc(auditLogs.occurredAt))
    .limit(30);

  return {
    student: { ...row.student, createdByName: row.createdByName },
    photoVersion: row.photoVersion,
    branch: row.branch,
    canUpdate,
    statusChanges: canUpdate ? [...STATUS_CHANGES[row.student.status]] : [],
    history,
  };
}

/**
 * A suggested Student ID for the registration form: this year's highest
 * "YYYY-NNNNN" ID plus one. Staff may keep it or type their own; uniqueness is
 * checked when the student is saved.
 */
export async function peekNextStudentNumber(): Promise<string> {
  const { rows } = await db.execute<{ next: string }>(sql`
    select to_char(now(), 'YYYY') || '-' || lpad((coalesce(max(substring(${students.studentNumber} from 6)::bigint), 0) + 1)::text, 5, '0') as next
    from ${students}
    where ${students.studentNumber} ~ ('^' || to_char(now(), 'YYYY') || '-[0-9]{5,15}$')`);
  return rows[0]!.next;
}
