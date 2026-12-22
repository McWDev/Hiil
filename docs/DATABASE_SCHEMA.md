# Database Design --- Neon PostgreSQL

## 1. Design rules

-   Use PostgreSQL `uuid` primary keys for internal identifiers.
-   Use immutable human-readable codes for branch and student
    references.
-   Add `branch_id` to branch-owned data.
-   Store money as `numeric(14,2)` and currency as an ISO 4217 code;
    never use floating-point for money.
-   Store timestamps as `timestamptz`.
-   Use `created_at`, `updated_at`, and where appropriate `created_by`.
-   Prefer status transitions and reversal records over destructive
    deletion.
-   Add indexes based on real query patterns and verify with
    `EXPLAIN ANALYZE`.
-   Use migrations; do not edit production schema manually.

## 2. Core relationships

``` mermaid
erDiagram
  BRANCH ||--o{ USER_BRANCH_SCOPE : grants
  USER ||--o{ USER_BRANCH_SCOPE : has
  BRANCH ||--o{ STUDENT_ENROLLMENT : hosts
  STUDENT ||--o{ STUDENT_ENROLLMENT : has
  STUDENT ||--o{ STUDENT_TRANSFER : requests
  BRANCH ||--o{ STUDENT_TRANSFER : source
  BRANCH ||--o{ STUDENT_TRANSFER : destination
  BRANCH ||--o{ CLASS_SECTION : owns
  CLASS_SECTION ||--o{ STUDENT_ENROLLMENT : contains
  STUDENT ||--o{ ATTENDANCE_RECORD : receives
  STUDENT ||--o{ EXAM_RESULT : earns
  STUDENT ||--o{ STUDENT_CHARGE : owes
  STUDENT_CHARGE ||--o{ PAYMENT_ALLOCATION : settled_by
  PAYMENT ||--o{ PAYMENT_ALLOCATION : allocates
```

## 3. Representative SQL baseline

The following is a starting schema, not a complete migration. Add
institution-specific fields, constraints, indexes and test fixtures
before production.

``` sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(30) NOT NULL UNIQUE,
  name varchar(160) NOT NULL,
  address text,
  phone varchar(40),
  email varchar(255),
  status varchar(30) NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (status IN ('PENDING_APPROVAL','ACTIVE','REJECTED','SUSPENDED','ARCHIVED')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid,
  decision_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(255) UNIQUE,
  username varchar(80) NOT NULL UNIQUE,
  password_hash text,
  full_name varchar(180) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'INVITED'
    CHECK (status IN ('INVITED','ACTIVE','SUSPENDED','DISABLED')),
  is_main_center boolean NOT NULL DEFAULT false,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(60) NOT NULL UNIQUE,
  name varchar(120) NOT NULL,
  description text
);

CREATE TABLE permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(100) NOT NULL UNIQUE,
  description text NOT NULL
);

CREATE TABLE role_permissions (
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE user_branch_scopes (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  PRIMARY KEY (user_id, branch_id)
);

CREATE TABLE students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_number varchar(40) NOT NULL UNIQUE,
  first_name varchar(100) NOT NULL,
  middle_name varchar(100),
  last_name varchar(100) NOT NULL,
  date_of_birth date,
  gender varchar(30),
  phone varchar(40),
  email varchar(255),
  guardian_name varchar(180),
  guardian_phone varchar(40),
  status varchar(30) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','INACTIVE','GRADUATED','WITHDRAWN','TRANSFERRED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL UNIQUE,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'PLANNED',
  CHECK (ends_on > starts_on)
);

CREATE TABLE terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id uuid NOT NULL REFERENCES academic_years(id),
  name varchar(80) NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  UNIQUE (academic_year_id, name),
  CHECK (ends_on > starts_on)
);

CREATE TABLE programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(40) NOT NULL UNIQUE,
  name varchar(160) NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE class_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES branches(id),
  program_id uuid REFERENCES programs(id),
  academic_year_id uuid NOT NULL REFERENCES academic_years(id),
  name varchar(120) NOT NULL,
  capacity integer CHECK (capacity IS NULL OR capacity > 0),
  UNIQUE (branch_id, academic_year_id, name)
);

CREATE TABLE student_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES students(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  class_section_id uuid NOT NULL REFERENCES class_sections(id),
  term_id uuid NOT NULL REFERENCES terms(id),
  status varchar(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','COMPLETED','CANCELLED','TRANSFERRED')),
  starts_on date NOT NULL,
  ends_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE TABLE student_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES students(id),
  from_branch_id uuid NOT NULL REFERENCES branches(id),
  to_branch_id uuid NOT NULL REFERENCES branches(id),
  requested_by uuid NOT NULL REFERENCES app_users(id),
  requested_at timestamptz NOT NULL DEFAULT now(),
  status varchar(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED','COMPLETED')),
  decision_by uuid REFERENCES app_users(id),
  decision_at timestamptz,
  decision_reason text,
  completed_at timestamptz,
  CHECK (from_branch_id <> to_branch_id)
);

CREATE TABLE attendance_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES branches(id),
  class_section_id uuid NOT NULL REFERENCES class_sections(id),
  subject_id uuid,
  session_date date NOT NULL,
  recorded_by uuid NOT NULL REFERENCES app_users(id),
  status varchar(20) NOT NULL DEFAULT 'DRAFT',
  UNIQUE (class_section_id, subject_id, session_date)
);

CREATE TABLE attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES attendance_sessions(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES students(id),
  status varchar(20) NOT NULL CHECK (status IN ('PRESENT','ABSENT','LATE','EXCUSED')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, student_id)
);

CREATE TABLE fee_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(40) NOT NULL UNIQUE,
  name varchar(120) NOT NULL,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE student_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES students(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  fee_category_id uuid NOT NULL REFERENCES fee_categories(id),
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL,
  due_date date,
  status varchar(20) NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN','PARTIAL','PAID','WAIVED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number varchar(50) NOT NULL UNIQUE,
  student_id uuid NOT NULL REFERENCES students(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL,
  method varchar(30) NOT NULL,
  reference varchar(120),
  received_at timestamptz NOT NULL DEFAULT now(),
  received_by uuid NOT NULL REFERENCES app_users(id),
  status varchar(20) NOT NULL DEFAULT 'POSTED'
    CHECK (status IN ('PENDING','POSTED','REVERSED','REFUNDED'))
);

CREATE TABLE payment_allocations (
  payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  charge_id uuid NOT NULL REFERENCES student_charges(id) ON DELETE RESTRICT,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  PRIMARY KEY (payment_id, charge_id)
);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES app_users(id),
  branch_id uuid REFERENCES branches(id),
  action varchar(120) NOT NULL,
  entity_type varchar(100) NOT NULL,
  entity_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  request_id varchar(100),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX idx_enrollments_branch_term
  ON student_enrollments(branch_id, term_id, status);
CREATE INDEX idx_students_number ON students(student_number);
CREATE INDEX idx_transfers_status_date ON student_transfers(status, requested_at);
CREATE INDEX idx_payments_branch_date ON payments(branch_id, received_at);
CREATE INDEX idx_audit_entity_time ON audit_logs(entity_type, entity_id, occurred_at DESC);
```

## 4. Additional tables required before production

Add and model: `subjects`, `courses`, `teacher_assignments`, `lessons`,
`examinations`, `exam_components`, `exam_results`, `grading_scales`,
`staff`, `departments`, `staff_attendance`, `leave_requests`,
`payroll_periods`, `payroll_items`, `expenses`, `branch_applications` if
branch requests are separate from branch records, `notifications`,
`documents`, `sessions`, and `idempotency_keys`.

## 5. Data integrity notes

-   The sample schema does not fully enforce one active enrollment per
    student. Add a partial unique index or a transactional domain rule
    after deciding whether concurrent enrollment is permitted.
-   Enforce that `class_sections.branch_id` matches the enrollment
    `branch_id`, using composite keys or service validation plus
    database constraints.
-   Enforce that charge, payment and student branch associations are
    valid for the relevant enrollment and policy.
-   Use a transactional counter or safe sequence strategy for
    human-readable student and receipt numbers.
-   Avoid storing uploaded file bytes in PostgreSQL; store private
    object keys and metadata.
-   Do not store raw passwords, payment credentials or secrets in these
    tables.
-   Consider PostgreSQL Row-Level Security as defense in depth, but do
    not rely on it without a verified session-context strategy and
    tests. Application-level authorization remains mandatory.
