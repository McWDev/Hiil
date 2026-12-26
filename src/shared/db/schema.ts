import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  char,
  date,
  numeric,
  primaryKey,
  uniqueIndex,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
  customType,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/**
 * Application users (docs/DATABASE_SCHEMA.md → app_users).
 * Login uses username + password; the password is stored only as an Argon2id hash.
 */
export const userStatuses = ["INVITED", "ACTIVE", "SUSPENDED", "DISABLED"] as const;
export type UserStatus = (typeof userStatuses)[number];

export const appUsers = pgTable(
  "app_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).unique(),
    username: varchar("username", { length: 80 }).notNull().unique(),
    passwordHash: text("password_hash"),
    fullName: varchar("full_name", { length: 180 }).notNull(),
    status: varchar("status", { length: 20, enum: userStatuses })
      .notNull()
      .default("INVITED"),
    isMainCenter: boolean("is_main_center").notNull().default(false),
    // Brute-force protection (docs/RBAC_SECURITY.md §5).
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "app_users_status_check",
      sql`${t.status} IN ('INVITED','ACTIVE','SUSPENDED','DISABLED')`,
    ),
  ],
);

/**
 * Server-side sessions. The browser cookie holds a random token;
 * only its SHA-256 hash is stored here, so a database leak does not leak sessions.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => appUsers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: text("user_agent"),
  },
  (t) => [
    index("idx_sessions_user").on(t.userId),
    index("idx_sessions_expires").on(t.expiresAt),
  ],
);

/** Audit log (docs/RBAC_SECURITY.md §8). Login success/failure and logout are recorded here. */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: uuid("actor_user_id").references(() => appUsers.id),
    // A deleted (never used) branch leaves its audit entries in place, unlinked.
    branchId: uuid("branch_id").references((): AnyPgColumn => branches.id, { onDelete: "set null" }),
    action: varchar("action", { length: 120 }).notNull(),
    entityType: varchar("entity_type", { length: 100 }).notNull(),
    entityId: uuid("entity_id"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    requestId: varchar("request_id", { length: 100 }),
    metadata: jsonb("metadata").notNull().default({}),
  },
  (t) => [
    index("idx_audit_entity_time").on(t.entityType, t.entityId, t.occurredAt.desc()),
    // Login rate limiting looks up recent failures by action + time.
    index("idx_audit_action_time").on(t.action, t.occurredAt.desc()),
  ],
);

export type AppUser = typeof appUsers.$inferSelect;
export type Session = typeof sessions.$inferSelect;

/* ======================================================================
 * Organization, students, finance and staff — baseline tables from
 * docs/DATABASE_SCHEMA.md §3 (modules arrive in phases 3–7; the dashboard
 * reads these now so its figures are real from day one).
 * ==================================================================== */

/**
 * Branch lifecycle (docs/WORKFLOWS.md §1): PENDING_APPROVAL → APPROVED (Main Center
 * decision) → ACTIVE (separate, explicit activation) ⇄ SUSPENDED; or → REJECTED.
 * Any decided branch can be ARCHIVED. Branch codes are never reused.
 */
export const branchStatuses = ["PENDING_APPROVAL", "APPROVED", "ACTIVE", "REJECTED", "SUSPENDED", "ARCHIVED"] as const;
export type BranchStatus = (typeof branchStatuses)[number];

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: varchar("code", { length: 30 }).notNull().unique(),
    name: varchar("name", { length: 160 }).notNull(),
    address: text("address"),
    phone: varchar("phone", { length: 40 }),
    email: varchar("email", { length: 255 }),
    status: varchar("status", { length: 30, enum: branchStatuses }).notNull().default("PENDING_APPROVAL"),
    /** BR-01: requested start date of the new branch. */
    requestedStartDate: date("requested_start_date"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
    submittedBy: uuid("submitted_by").references((): AnyPgColumn => appUsers.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    // Docs gap fixed: decided_by now references app_users.
    decidedBy: uuid("decided_by").references(() => appUsers.id),
    decisionReason: text("decision_reason"),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "branches_status_check",
      sql`${t.status} IN ('PENDING_APPROVAL','APPROVED','ACTIVE','REJECTED','SUSPENDED','ARCHIVED')`,
    ),
  ],
);

/** Which branches a (non–Main Center) user may access. */
export const userBranchScopes = pgTable(
  "user_branch_scopes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => appUsers.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.branchId] })],
);

export const changeRequestStatuses = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;
export type ChangeRequestStatus = (typeof changeRequestStatuses)[number];

/** Branch fields that only Main Center may change directly (BR-07). */
export type BranchChange = { from: string | null; to: string | null };
export type BranchChanges = Partial<Record<"name" | "address" | "phone" | "email", BranchChange>>;

/**
 * BR-07: a branch asks Main Center to change centrally controlled details.
 * At most one PENDING request per branch; approval applies `changes` to the branch.
 */
export const branchChangeRequests = pgTable(
  "branch_change_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    status: varchar("status", { length: 20, enum: changeRequestStatuses }).notNull().default("PENDING"),
    /** Field → { from, to }; `from` is the value when the request was made. */
    changes: jsonb("changes").$type<BranchChanges>().notNull(),
    reason: text("reason").notNull(),
    requestedBy: uuid("requested_by").references(() => appUsers.id, { onDelete: "set null" }),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid("decided_by").references(() => appUsers.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionReason: text("decision_reason"),
  },
  (t) => [
    check("branch_change_requests_status_check", sql`${t.status} IN ('PENDING','APPROVED','REJECTED','CANCELLED')`),
    uniqueIndex("uq_one_pending_change_per_branch").on(t.branchId).where(sql`${t.status} = 'PENDING'`),
    index("branch_change_requests_branch_idx").on(t.branchId, t.requestedAt),
  ],
);

/* ---------- Roles and permissions (docs/RBAC_SECURITY.md; seeded from rbac/catalog.ts) ---------- */

export const roleScopes = ["INSTITUTION", "BRANCH"] as const;

export const roles = pgTable(
  "roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: varchar("code", { length: 60 }).notNull().unique(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    /** INSTITUTION roles apply everywhere (Main Center accounts only); BRANCH roles apply to assigned branches. */
    scope: varchar("scope", { length: 20, enum: roleScopes }).notNull().default("BRANCH"),
    /** Built-in roles are managed by the seed and cannot be edited in the app. */
    isSystem: boolean("is_system").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("roles_scope_check", sql`${t.scope} IN ('INSTITUTION','BRANCH')`)],
);

export const permissions = pgTable("permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: varchar("code", { length: 100 }).notNull().unique(),
  description: text("description").notNull(),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: uuid("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })],
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => appUsers.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    grantedBy: uuid("granted_by").references(() => appUsers.id, { onDelete: "set null" }),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] }), index("idx_user_roles_role").on(t.roleId)],
);

/**
 * One-time links that let a person set their password: INVITE for new accounts,
 * RESET when an administrator issues a new sign-in link. Only a SHA-256 hash of
 * the token is stored; issuing a new link revokes the user's older ones.
 */
export const invitationPurposes = ["INVITE", "RESET"] as const;

export const userInvitations = pgTable(
  "user_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => appUsers.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    purpose: varchar("purpose", { length: 10, enum: invitationPurposes }).notNull(),
    createdBy: uuid("created_by").references(() => appUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_user_invitations_user").on(t.userId),
    check("user_invitations_purpose_check", sql`${t.purpose} IN ('INVITE','RESET')`),
  ],
);

export const studentStatuses = ["ACTIVE", "INACTIVE", "GRADUATED", "WITHDRAWN", "TRANSFERRED"] as const;
export type StudentStatus = (typeof studentStatuses)[number];

/** Institution-wide student identity; branch membership comes from enrollments. */
/** ST-02: institution-wide student numbers ("2026-00001"); never reused. */
export const studentNumberSeq = pgSequence("student_number_seq", { startWith: 1, increment: 1 });

export const students = pgTable(
  "students",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentNumber: varchar("student_number", { length: 40 }).notNull().unique(),
    /**
     * Owning branch (docs gap: the schema only linked students to branches through
     * enrollments). Changed only by the transfer workflow (ST-07), never by an edit.
     */
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    /** One full name as written by the family (stored with single spaces). */
    fullName: varchar("full_name", { length: 200 }).notNull(),
    dateOfBirth: date("date_of_birth"),
    placeOfBirth: varchar("place_of_birth", { length: 120 }),
    bloodType: varchar("blood_type", { length: 8 }),
    educationLevel: varchar("education_level", { length: 30 }),
    orphanStatus: varchar("orphan_status", { length: 30 }),
    /** "Institution": the school the student attended before joining. */
    previousSchool: varchar("previous_school", { length: 200 }),
    gender: varchar("gender", { length: 30 }),
    phone: varchar("phone", { length: 40 }),
    email: varchar("email", { length: 255 }),
    address: text("address"),
    guardianName: varchar("guardian_name", { length: 180 }),
    guardianRelationship: varchar("guardian_relationship", { length: 60 }),
    guardianPhone: varchar("guardian_phone", { length: 40 }),
    status: varchar("status", { length: 30, enum: studentStatuses }).notNull().default("ACTIVE"),
    admissionDate: date("admission_date"),
    createdBy: uuid("created_by").references(() => appUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("students_branch_status_idx").on(t.branchId, t.status),
    index("students_full_name_idx").on(sql`lower(${t.fullName})`),
    check(
      "students_status_check",
      sql`${t.status} IN ('ACTIVE','INACTIVE','GRADUATED','WITHDRAWN','TRANSFERRED')`,
    ),
  ],
);

/** Student photo (one per student), kept apart so lists never load the bytes. */
export const studentPhotos = pgTable(
  "student_photos",
  {
    studentId: uuid("student_id")
      .primaryKey()
      .references(() => students.id, { onDelete: "cascade" }),
    contentType: varchar("content_type", { length: 40 }).notNull(),
    data: bytea("data").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("student_photos_type_check", sql`${t.contentType} IN ('image/jpeg','image/png','image/webp')`),
    check("student_photos_size_check", sql`${t.sizeBytes} > 0 AND ${t.sizeBytes} <= 2097152`),
  ],
);

export const academicYearStatuses = ["PLANNED", "ACTIVE", "CLOSED"] as const;
export type AcademicYearStatus = (typeof academicYearStatuses)[number];

export const academicYears = pgTable(
  "academic_years",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 80 }).notNull().unique(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    status: varchar("status", { length: 20, enum: academicYearStatuses }).notNull().default("PLANNED"),
  },
  (t) => [
    check("academic_years_dates_check", sql`${t.endsOn} > ${t.startsOn}`),
    check("academic_years_status_check", sql`${t.status} IN ('PLANNED','ACTIVE','CLOSED')`),
    // At most one current academic year for the institution.
    uniqueIndex("uq_one_active_academic_year").on(t.status).where(sql`${t.status} = 'ACTIVE'`),
  ],
);

export const terms = pgTable(
  "terms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    academicYearId: uuid("academic_year_id")
      .notNull()
      .references(() => academicYears.id),
    name: varchar("name", { length: 80 }).notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
  },
  (t) => [
    uniqueIndex("terms_year_name_unique").on(t.academicYearId, t.name),
    check("terms_dates_check", sql`${t.endsOn} > ${t.startsOn}`),
  ],
);

/**
 * Teaching courses (subjects) offered by the institution, defined by Main Center
 * and shared by every branch. Each class lists the courses taught in it.
 */
export const courses = pgTable("courses", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: varchar("code", { length: 40 }).notNull().unique(),
  name: varchar("name", { length: 160 }).notNull(),
  description: varchar("description", { length: 500 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const classSections = pgTable(
  "class_sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    academicYearId: uuid("academic_year_id")
      .notNull()
      .references(() => academicYears.id),
    name: varchar("name", { length: 120 }).notNull(),
    capacity: integer("capacity"),
  },
  (t) => [
    uniqueIndex("class_sections_branch_year_name_unique").on(t.branchId, t.academicYearId, t.name),
    check("class_sections_capacity_check", sql`${t.capacity} IS NULL OR ${t.capacity} > 0`),
  ],
);

/** The courses taught in a class. */
export const classCourses = pgTable(
  "class_courses",
  {
    classSectionId: uuid("class_section_id")
      .notNull()
      .references(() => classSections.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "restrict" }),
    addedBy: uuid("added_by").references(() => appUsers.id),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.classSectionId, t.courseId] }), index("idx_class_courses_course").on(t.courseId)],
);

export const enrollmentStatuses = ["ACTIVE", "COMPLETED", "CANCELLED", "TRANSFERRED"] as const;
export type EnrollmentStatus = (typeof enrollmentStatuses)[number];

export const studentEnrollments = pgTable(
  "student_enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    classSectionId: uuid("class_section_id")
      .notNull()
      .references(() => classSections.id),
    termId: uuid("term_id")
      .notNull()
      .references(() => terms.id),
    status: varchar("status", { length: 20, enum: enrollmentStatuses }).notNull().default("ACTIVE"),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on"),
    createdBy: uuid("created_by").references(() => appUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    endedBy: uuid("ended_by").references(() => appUsers.id, { onDelete: "set null" }),
    /** Why the enrollment ended: class change, end of term, student status, or a correction. */
    endReason: text("end_reason"),
  },
  (t) => [
    index("idx_enrollments_class_status").on(t.classSectionId, t.status),
    index("idx_enrollments_student").on(t.studentId, t.startsOn),
    index("idx_enrollments_branch_term").on(t.branchId, t.termId, t.status),
    // Docs gap fixed: at most one ACTIVE enrollment per student (no concurrent enrollment policy yet).
    uniqueIndex("uq_one_active_enrollment_per_student").on(t.studentId).where(sql`${t.status} = 'ACTIVE'`),
    check(
      "student_enrollments_status_check",
      sql`${t.status} IN ('ACTIVE','COMPLETED','CANCELLED','TRANSFERRED')`,
    ),
    check("student_enrollments_dates_check", sql`${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`),
  ],
);

/**
 * Student transfers between branches (ST-07, WORKFLOWS §2). A branch requests, Main
 * Center decides. Approval completes the move in one transaction: the student keeps
 * their identity and history, the source enrollment is marked TRANSFERRED, and an
 * optional destination class is opened. APPROVED is reserved for a future
 * "destination confirms readiness" policy.
 */
export const transferStatuses = ["PENDING", "APPROVED", "REJECTED", "CANCELLED", "COMPLETED"] as const;
export type TransferStatus = (typeof transferStatuses)[number];

export const studentTransfers = pgTable(
  "student_transfers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id),
    fromBranchId: uuid("from_branch_id")
      .notNull()
      .references(() => branches.id),
    toBranchId: uuid("to_branch_id")
      .notNull()
      .references(() => branches.id),
    reason: text("reason").notNull(),
    status: varchar("status", { length: 20, enum: transferStatuses }).notNull().default("PENDING"),
    requestedBy: uuid("requested_by").references(() => appUsers.id, { onDelete: "set null" }),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    decisionBy: uuid("decision_by").references(() => appUsers.id, { onDelete: "set null" }),
    decisionAt: timestamp("decision_at", { withTimezone: true }),
    decisionReason: text("decision_reason"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    /** Enrollment closed at the source and opened at the destination (if any). */
    fromEnrollmentId: uuid("from_enrollment_id").references(() => studentEnrollments.id),
    toEnrollmentId: uuid("to_enrollment_id").references(() => studentEnrollments.id),
  },
  (t) => [
    check("student_transfers_status_check", sql`${t.status} IN ('PENDING','APPROVED','REJECTED','CANCELLED','COMPLETED')`),
    check("student_transfers_branches_check", sql`${t.fromBranchId} <> ${t.toBranchId}`),
    uniqueIndex("uq_one_open_transfer_per_student").on(t.studentId).where(sql`${t.status} IN ('PENDING','APPROVED')`),
    index("idx_transfers_status_date").on(t.status, t.requestedAt),
    index("idx_transfers_student").on(t.studentId, t.requestedAt),
  ],
);

/**
 * Attendance (FUNCTIONAL_REQUIREMENTS §5, WORKFLOWS §4): one register per class per
 * day. A register is saved as a DRAFT, then SUBMITTED, after which only users with
 * attendance.correct may change it, with a reason (audited).
 */
export const attendanceSessionStatuses = ["DRAFT", "SUBMITTED"] as const;
export type AttendanceSessionStatus = (typeof attendanceSessionStatuses)[number];
export const attendanceStatuses = ["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const;
export type AttendanceStatus = (typeof attendanceStatuses)[number];

export const attendanceSessions = pgTable(
  "attendance_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    classSectionId: uuid("class_section_id")
      .notNull()
      .references(() => classSections.id),
    termId: uuid("term_id")
      .notNull()
      .references(() => terms.id),
    sessionDate: date("session_date").notNull(),
    status: varchar("status", { length: 20, enum: attendanceSessionStatuses }).notNull().default("DRAFT"),
    recordedBy: uuid("recorded_by").references(() => appUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    submittedBy: uuid("submitted_by").references(() => appUsers.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
  },
  (t) => [
    check("attendance_sessions_status_check", sql`${t.status} IN ('DRAFT','SUBMITTED')`),
    uniqueIndex("uq_attendance_class_day").on(t.classSectionId, t.sessionDate),
    index("idx_attendance_sessions_branch_date").on(t.branchId, t.sessionDate),
  ],
);

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => attendanceSessions.id, { onDelete: "restrict" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id),
    status: varchar("status", { length: 20, enum: attendanceStatuses }).notNull(),
    note: varchar("note", { length: 300 }),
    updatedBy: uuid("updated_by").references(() => appUsers.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("attendance_records_status_check", sql`${t.status} IN ('PRESENT','ABSENT','LATE','EXCUSED')`),
    uniqueIndex("uq_attendance_session_student").on(t.sessionId, t.studentId),
    index("idx_attendance_records_student").on(t.studentId),
  ],
);

/**
 * Examinations (FUNCTIONAL_REQUIREMENTS §6, WORKFLOWS §5).
 * An exam (e.g. "Midterm") belongs to one branch and one term. It has papers: one per
 * class and course, with maximum marks and a sitting date. Marks are saved as a draft
 * and submitted per paper; the exam is then published, which freezes the grading scale
 * used. Published results change only after a reopen (reason required, audited).
 */
export const examStatuses = ["SETUP", "MARKING", "PUBLISHED"] as const;
export type ExamStatus = (typeof examStatuses)[number];
export const examPaperStatuses = ["DRAFT", "SUBMITTED"] as const;
export type ExamPaperStatus = (typeof examPaperStatuses)[number];

/** One row of the institution's grading scale: the grade for averages from minPercent up. */
export type GradeBand = { grade: string; minPercent: number; remark: string | null; isPass: boolean };

export const gradeBands = pgTable(
  "grade_bands",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    grade: varchar("grade", { length: 5 }).notNull().unique(),
    minPercent: numeric("min_percent", { precision: 5, scale: 2, mode: "number" }).notNull().unique(),
    remark: varchar("remark", { length: 60 }),
    isPass: boolean("is_pass").notNull().default(true),
  },
  (t) => [check("grade_bands_min_check", sql`${t.minPercent} >= 0 AND ${t.minPercent} <= 100`)],
);

export const exams = pgTable(
  "exams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    termId: uuid("term_id")
      .notNull()
      .references(() => terms.id),
    name: varchar("name", { length: 120 }).notNull(),
    /** Share of the term result, in percent (optional). */
    weight: integer("weight"),
    startsOn: date("starts_on"),
    endsOn: date("ends_on"),
    status: varchar("status", { length: 20, enum: examStatuses }).notNull().default("SETUP"),
    /** The grading scale in force when the results were published. */
    gradeScale: jsonb("grade_scale").$type<GradeBand[]>(),
    createdBy: uuid("created_by").references(() => appUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    publishedBy: uuid("published_by").references(() => appUsers.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (t) => [
    check("exams_status_check", sql`${t.status} IN ('SETUP','MARKING','PUBLISHED')`),
    check("exams_weight_check", sql`${t.weight} IS NULL OR (${t.weight} >= 1 AND ${t.weight} <= 100)`),
    check("exams_dates_check", sql`${t.startsOn} IS NULL OR ${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`),
    uniqueIndex("uq_exams_branch_term_name").on(t.branchId, t.termId, t.name),
    index("idx_exams_term").on(t.termId),
  ],
);

export const examPapers = pgTable(
  "exam_papers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    classSectionId: uuid("class_section_id")
      .notNull()
      .references(() => classSections.id),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id),
    maxMarks: numeric("max_marks", { precision: 6, scale: 2, mode: "number" }).notNull(),
    sitsOn: date("sits_on"),
    status: varchar("status", { length: 20, enum: examPaperStatuses }).notNull().default("DRAFT"),
    submittedBy: uuid("submitted_by").references(() => appUsers.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
  },
  (t) => [
    check("exam_papers_status_check", sql`${t.status} IN ('DRAFT','SUBMITTED')`),
    check("exam_papers_max_check", sql`${t.maxMarks} > 0 AND ${t.maxMarks} <= 1000`),
    uniqueIndex("uq_exam_papers_exam_class_course").on(t.examId, t.classSectionId, t.courseId),
    index("idx_exam_papers_class").on(t.classSectionId),
  ],
);

export const examMarks = pgTable(
  "exam_marks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paperId: uuid("paper_id")
      .notNull()
      .references(() => examPapers.id, { onDelete: "restrict" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id),
    /** null when the student was absent. */
    marks: numeric("marks", { precision: 6, scale: 2, mode: "number" }),
    absent: boolean("absent").notNull().default(false),
    updatedBy: uuid("updated_by").references(() => appUsers.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("exam_marks_value_check", sql`(${t.absent} AND ${t.marks} IS NULL) OR (NOT ${t.absent} AND ${t.marks} IS NOT NULL AND ${t.marks} >= 0)`),
    uniqueIndex("uq_exam_marks_paper_student").on(t.paperId, t.studentId),
    index("idx_exam_marks_student").on(t.studentId),
  ],
);

/**
 * Finance (FUNCTIONAL_REQUIREMENTS §7, WORKFLOWS §6). Amounts are numeric(14,2) in the
 * institution currency. A charge's net due is amount − discount − waived (approved
 * waivers); its balance is net due minus allocations of POSTED payments. Payments are
 * never deleted: a reversal or refund changes the status and keeps the record.
 */
export const feeCategories = pgTable("fee_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: varchar("code", { length: 40 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
});

/** A branch's fees for one term: a list of categories with amounts and due dates. */
export const feePlans = pgTable(
  "fee_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    termId: uuid("term_id")
      .notNull()
      .references(() => terms.id),
    name: varchar("name", { length: 120 }).notNull(),
    createdBy: uuid("created_by").references(() => appUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("uq_fee_plans_branch_term_name").on(t.branchId, t.termId, t.name)],
);

export const feePlanItems = pgTable(
  "fee_plan_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => feePlans.id, { onDelete: "cascade" }),
    feeCategoryId: uuid("fee_category_id")
      .notNull()
      .references(() => feeCategories.id),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    dueDate: date("due_date"),
  },
  (t) => [
    uniqueIndex("uq_fee_plan_items_plan_category").on(t.planId, t.feeCategoryId),
    check("fee_plan_items_amount_check", sql`${t.amount} > 0`),
  ],
);

export const chargeStatuses = ["OPEN", "PARTIAL", "PAID", "WAIVED", "CANCELLED"] as const;
export type ChargeStatus = (typeof chargeStatuses)[number];

export const studentCharges = pgTable(
  "student_charges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    feeCategoryId: uuid("fee_category_id")
      .notNull()
      .references(() => feeCategories.id),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    dueDate: date("due_date"),
    status: varchar("status", { length: 20, enum: chargeStatuses }).notNull().default("OPEN"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** What the charge is for, e.g. "Tuition · Term 1". */
    description: varchar("description", { length: 200 }),
    termId: uuid("term_id").references(() => terms.id),
    /** Set when generated from a fee plan: one charge per student per plan item. */
    feePlanItemId: uuid("fee_plan_item_id").references(() => feePlanItems.id, { onDelete: "restrict" }),
    discount: numeric("discount", { precision: 14, scale: 2 }).notNull().default("0"),
    discountReason: varchar("discount_reason", { length: 300 }),
    /** Sum of approved waivers. */
    waived: numeric("waived", { precision: 14, scale: 2 }).notNull().default("0"),
    createdBy: uuid("created_by").references(() => appUsers.id, { onDelete: "set null" }),
    cancelledBy: uuid("cancelled_by").references(() => appUsers.id, { onDelete: "set null" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: varchar("cancel_reason", { length: 300 }),
  },
  (t) => [
    index("idx_charges_branch_status").on(t.branchId, t.status),
    index("idx_charges_student").on(t.studentId),
    uniqueIndex("uq_charges_student_plan_item").on(t.studentId, t.feePlanItemId),
    check("student_charges_amount_check", sql`${t.amount} >= 0`),
    check("student_charges_reductions_check", sql`${t.discount} >= 0 AND ${t.waived} >= 0 AND ${t.discount} + ${t.waived} <= ${t.amount}`),
    check(
      "student_charges_status_check",
      sql`${t.status} IN ('OPEN','PARTIAL','PAID','WAIVED','CANCELLED')`,
    ),
  ],
);

export const paymentStatuses = ["PENDING", "POSTED", "REVERSED", "REFUNDED"] as const;
export type PaymentStatus = (typeof paymentStatuses)[number];

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    receiptNumber: varchar("receipt_number", { length: 50 }).notNull().unique(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    method: varchar("method", { length: 30 }).notNull(),
    reference: varchar("reference", { length: 120 }),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    receivedBy: uuid("received_by")
      .notNull()
      .references(() => appUsers.id),
    status: varchar("status", { length: 20, enum: paymentStatuses }).notNull().default("POSTED"),
    /** Sent with the form so a double submit records the payment once. */
    idempotencyKey: uuid("idempotency_key").unique(),
    note: varchar("note", { length: 300 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    reversedBy: uuid("reversed_by").references(() => appUsers.id, { onDelete: "set null" }),
    reversedAt: timestamp("reversed_at", { withTimezone: true }),
    reversalReason: varchar("reversal_reason", { length: 300 }),
  },
  (t) => [
    index("idx_payments_branch_date").on(t.branchId, t.receivedAt),
    index("idx_payments_student").on(t.studentId),
    check("payments_amount_check", sql`${t.amount} > 0`),
    check("payments_status_check", sql`${t.status} IN ('PENDING','POSTED','REVERSED','REFUNDED')`),
  ],
);

export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    chargeId: uuid("charge_id")
      .notNull()
      .references(() => studentCharges.id, { onDelete: "restrict" }),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.paymentId, t.chargeId] }),
    check("payment_allocations_amount_check", sql`${t.amount} > 0`),
  ],
);

export const waiverStatuses = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;
export type WaiverStatus = (typeof waiverStatuses)[number];

/** A request to waive part of a charge. A second person approves it (finance.waivers.approve). */
export const chargeWaivers = pgTable(
  "charge_waivers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chargeId: uuid("charge_id")
      .notNull()
      .references(() => studentCharges.id, { onDelete: "restrict" }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    reason: varchar("reason", { length: 500 }).notNull(),
    status: varchar("status", { length: 20, enum: waiverStatuses }).notNull().default("PENDING"),
    requestedBy: uuid("requested_by").references(() => appUsers.id, { onDelete: "set null" }),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid("decided_by").references(() => appUsers.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: varchar("decision_note", { length: 500 }),
  },
  (t) => [
    check("charge_waivers_amount_check", sql`${t.amount} > 0`),
    check("charge_waivers_status_check", sql`${t.status} IN ('PENDING','APPROVED','REJECTED','CANCELLED')`),
    index("idx_charge_waivers_branch_status").on(t.branchId, t.status),
    // At most one open request per charge.
    uniqueIndex("uq_charge_waivers_pending").on(t.chargeId).where(sql`${t.status} = 'PENDING'`),
  ],
);

/** Next receipt number per branch and calendar year (incremented in the payment transaction). */
export const receiptCounters = pgTable(
  "receipt_counters",
  {
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    year: integer("year").notNull(),
    last: integer("last").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.branchId, t.year] })],
);

export const employmentStatuses = ["ACTIVE", "ON_LEAVE", "SUSPENDED", "TERMINATED"] as const;

/**
 * Staff (HRM). Not specified column-by-column in the docs (§4 lists it as required);
 * minimal baseline: identity, branch assignment, job and employment status.
 * Salary data will live in separate, more restricted payroll tables.
 */
export const staff = pgTable(
  "staff",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffNumber: varchar("staff_number", { length: 40 }).notNull().unique(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    userId: uuid("user_id").references(() => appUsers.id), // optional login account
    fullName: varchar("full_name", { length: 180 }).notNull(),
    jobTitle: varchar("job_title", { length: 120 }),
    phone: varchar("phone", { length: 40 }),
    email: varchar("email", { length: 255 }),
    employmentStatus: varchar("employment_status", { length: 20, enum: employmentStatuses })
      .notNull()
      .default("ACTIVE"),
    hiredOn: date("hired_on"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_staff_branch_status").on(t.branchId, t.employmentStatus),
    check(
      "staff_employment_status_check",
      sql`${t.employmentStatus} IN ('ACTIVE','ON_LEAVE','SUSPENDED','TERMINATED')`,
    ),
  ],
);
