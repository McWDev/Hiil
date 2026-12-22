# Hiil Aid Management System (HAMS)

# Complete Project Documentation

------------------------------------------------------------------------

```{=html}
<!-- Source: PROJECT_CHARTER.md -->
```
# Project Charter

## 1. Executive summary

Hiil Aid Management System (HAMS) will digitize and centralize the
operations of a single education institution with multiple branches. It
will provide branch-level operational tools and a Main Center control
plane for institutional oversight. The system will support student
lifecycle management, academic delivery, attendance, examinations,
finance, HRM, user administration, reporting and cross-branch mobility.

## 2. Vision

Provide a secure, dependable and extensible institutional platform that
makes accurate information available to authorized staff at the right
branch and to central leadership across the institution.

## 3. Objectives

-   Replace fragmented manual processes with standardized digital
    workflows.
-   Maintain a consistent student and staff record across the
    institution.
-   Give branches controlled autonomy for day-to-day academic and
    administrative work.
-   Centralize branch approval, student transfer approval and
    institution-wide governance.
-   Improve the accuracy and timeliness of academic, financial and HR
    reports.
-   Maintain reliable audit trails for sensitive actions.
-   Establish a cloud architecture that can scale as branches and users
    grow.
-   Prepare clean, governed data for future AI-assisted insights.

## 4. Stakeholders

  -----------------------------------------------------------------------
  Stakeholder                         Main responsibility
  ----------------------------------- -----------------------------------
  Institution leadership              Policy, oversight and strategic
                                      decisions

  Main Center administrators          Branch approvals, central
                                      configuration and oversight

  Branch administrators               Local operations and branch data
                                      quality

  Academic managers                   Programs, classes, subjects and
                                      academic calendars

  Teachers                            Lessons, attendance and assessment
                                      entry

  Examination officers                Exam schedules, marks and result
                                      publication

  Finance officers                    Fee setup, receipts, payments and
                                      reconciliation

  HR officers                         Staff records, attendance, leave
                                      and payroll

  Students/guardians                  Access to permitted personal
                                      academic and financial information

  Technical administrators            Hosting, security, maintenance and
                                      support
  -----------------------------------------------------------------------

## 5. Scope

### In scope for the initial product

-   Institution and branch configuration.
-   Branch application, review, approval, rejection and activation.
-   User accounts, roles and granular permissions.
-   Student admissions, profiles, enrollment and status history.
-   Student transfers between branches with Main Center approval.
-   Academic years, terms, classes, subjects, courses and timetables.
-   Lessons and teacher allocation.
-   Attendance recording and reporting.
-   Examination setup, marks, grading and result publication.
-   Fee structures, invoices/charges, payments, receipts and expenses.
-   Staff records, departments, leave, attendance and payroll
    preparation.
-   Dashboards, operational reports, exports and notifications.
-   Audit logging, backups and administrative settings.

### Out of scope unless separately approved

-   Multi-institution SaaS tenancy.
-   Automated AI decisions about admissions, discipline, grading, hiring
    or financial eligibility.
-   Full accounting/ERP compliance without a defined chart of accounts
    and accounting policy.
-   Biometric attendance hardware integrations.
-   Native iOS/Android apps.
-   Humanitarian beneficiary or aid-distribution case management. The
    project name does not itself define this functionality.

## 6. Assumptions and policy decisions to confirm

-   One legal institution operates all branches.
-   Main Center has the final approval authority for branch activation
    and student transfers.
-   Branches share one Neon database, with strict server-enforced branch
    access.
-   Each student has one institution-wide immutable identifier.
-   A student can have historical enrollments at multiple branches, but
    only one active primary enrollment at a time unless an approved
    concurrent-enrollment policy is introduced.
-   Academic grading, fee schedules, payroll and retention policies are
    configurable and must be approved by the institution.

## 7. Success measures

-   All active branches are represented accurately in the system.
-   No unapproved branch can access operational modules.
-   Every transfer has a traceable request, decision and history.
-   Branch users cannot read or change another branch's restricted
    records.
-   Academic and finance totals reconcile with approved source records.
-   Critical workflows have automated tests and audit coverage.
-   Backup restoration is successfully tested before production launch.

## 8. Governance

A project steering group should approve scope, policies and releases. A
product owner maintains priorities. A technical lead owns architecture
and security. Each module should have a named business owner who signs
off its acceptance criteria.

------------------------------------------------------------------------

```{=html}
<!-- Source: FUNCTIONAL_REQUIREMENTS.md -->
```
# Functional Requirements

## 1. Requirement conventions

Priority: **M** = must-have for initial release; **S** = should-have;
**L** = later release. Requirements are testable and should be assigned
stable IDs in the issue tracker.

## 2. Main Center and branch management

  ------------------------------------------------------------------------
  ID                                        Priority Requirement
  --------------------- ---------------------------- ---------------------
  BR-01                                            M Main Center can
                                                     create a branch
                                                     application with
                                                     name, code, location,
                                                     contacts and
                                                     requested start date.

  BR-02                                            M A new branch starts
                                                     in `PENDING_APPROVAL`
                                                     and cannot conduct
                                                     normal operations
                                                     before approval.

  BR-03                                            M Only an authorized
                                                     Main Center approver
                                                     can approve or reject
                                                     a branch.

  BR-04                                            M Approval records
                                                     approver, timestamp,
                                                     decision and optional
                                                     reason.

  BR-05                                            M Main Center can
                                                     activate, suspend or
                                                     archive a branch with
                                                     a reason and audit
                                                     event.

  BR-06                                            M Main Center can view
                                                     institution-wide
                                                     branch dashboards and
                                                     filter by branch.

  BR-07                                            S Branches can submit
                                                     change requests for
                                                     centrally controlled
                                                     details.
  ------------------------------------------------------------------------

## 3. Student management

  ------------------------------------------------------------------------
  ID                                        Priority Requirement
  --------------------- ---------------------------- ---------------------
  ST-01                                            M Authorized branch
                                                     users can register
                                                     students and capture
                                                     approved profile
                                                     fields.

  ST-02                                            M System assigns a
                                                     unique
                                                     institution-wide
                                                     student number.

  ST-03                                            M Student profile
                                                     contains contact,
                                                     guardian, enrollment
                                                     and status
                                                     information subject
                                                     to privacy policy.

  ST-04                                            M Student records
                                                     support active,
                                                     inactive, graduated,
                                                     withdrawn and
                                                     transferred statuses.

  ST-05                                            M Authorized users can
                                                     search students
                                                     within their
                                                     permitted scope.

  ST-06                                            M Main Center can
                                                     search
                                                     institution-wide
                                                     student records.

  ST-07                                            M Student transfer must
                                                     use the formal
                                                     approval workflow;
                                                     branch users cannot
                                                     directly change the
                                                     student's owning
                                                     branch.

  ST-08                                            M Student academic and
                                                     transfer history
                                                     remains available
                                                     after transfer.

  ST-09                                            S Student/guardian
                                                     portal can view
                                                     permitted attendance,
                                                     results and balances.
  ------------------------------------------------------------------------

## 4. Academic management

-   Create academic years and terms with start/end dates and lifecycle
    states.
-   Configure programs, courses, subjects, classes and sections.
-   Assign teachers to classes/subjects with effective dates.
-   Build timetables and lesson plans.
-   Enroll students into a class/section for a given term.
-   Prevent overlapping or invalid enrollments according to institution
    policy.
-   Preserve historical academic records when a student changes class or
    branch.

## 5. Attendance

-   Teachers or authorized staff can record attendance for a scheduled
    lesson/session.
-   Supported statuses should be configurable, with a baseline of
    present, absent, late and excused.
-   Prevent duplicate attendance for the same student and session.
-   Allow corrections only to authorized users, requiring a reason and
    audit event.
-   Provide daily, class, student and branch-level summaries.

## 6. Examinations

-   Create examination periods, assessments and schedules.
-   Define maximum marks, weighting and grading scheme.
-   Enter marks with validation and controlled submission.
-   Support review/approval before result publication.
-   Restrict editing after publication; corrections require authorized
    reopening and audit trail.
-   Generate student result sheets, class summaries and transcripts.

## 7. Finance

-   Configure fee categories, fee plans, due dates, discounts and
    approved waivers.
-   Generate student charges/invoices for an enrollment or period.
-   Record payments with amount, date, method, reference and receiving
    user.
-   Generate uniquely numbered receipts.
-   Support partial payments, outstanding balances and reversals through
    compensating transactions.
-   Record expenses with category, branch, supporting documents and
    approval state.
-   Provide cash collection, outstanding balance, expense and branch
    comparison reports.
-   Never delete a posted payment; use reversal/refund entries and
    retain the original record.

## 8. HRM

-   Maintain staff profiles, employment status, job title, department
    and branch assignment.
-   Track staff attendance and leave requests.
-   Maintain salary components and payroll periods.
-   Calculate payroll according to institution-approved rules.
-   Require review/approval before payroll finalization.
-   Restrict salary and personal records to explicitly authorized
    HR/finance roles.

## 9. Users, roles and permissions

-   Create, invite, activate, suspend and deactivate user accounts.
-   Assign one or more roles with a defined branch scope.
-   Support permission checks at module and action level: view, create,
    update, approve, publish, export and manage.
-   Prevent users from granting permissions above their own authority.
-   Require Main Center authorization for central roles and sensitive
    cross-branch privileges.
-   Record role, permission and account status changes in the audit log.

## 10. Reports and notifications

-   Dashboards must show data only within the viewer's authorized scope.
-   Reports must include filters, generation time, branch and period.
-   Exported reports must respect the same access rules as on-screen
    data.
-   Notifications should be generated for branch decisions, transfer
    decisions, payment receipts, exam publication and approval tasks.
-   Notifications are informational; authorization is always rechecked
    when a user opens a linked record.

## 11. Non-functional requirements

  -----------------------------------------------------------------------
  Area                                Requirement
  ----------------------------------- -----------------------------------
  Security                            TLS in transit, managed secrets,
                                      least privilege, secure sessions
                                      and server-side authorization.

  Privacy                             Collect only necessary personal
                                      data; apply access, retention and
                                      deletion policies.

  Availability                        Define target with hosting
                                      providers; design graceful failure
                                      and recovery.

  Performance                         Paginate large lists, index
                                      frequent filters and avoid
                                      unbounded queries.

  Accessibility                       Target WCAG 2.2 AA for key user
                                      journeys.

  Localization                        Support English initially; design
                                      for Somali and other languages.

  Auditability                        Record actor, action, target,
                                      timestamp, branch context and safe
                                      change metadata.

  Maintainability                     TypeScript, modular domains,
                                      migrations, automated tests and
                                      documented APIs.

  Scalability                         Stateless app instances, pooled
                                      database connections and
                                      asynchronous jobs.
  -----------------------------------------------------------------------

## 12. Acceptance baseline

A feature is accepted only when its workflow, permissions, validation,
audit events, error states, automated tests and user-facing
documentation are complete.

------------------------------------------------------------------------

```{=html}
<!-- Source: SYSTEM_ARCHITECTURE.md -->
```
# System Architecture

## 1. Architecture style

Use a **modular monolith** for the first release. This keeps deployment
and transactions manageable while separating business domains in code.
Extract a service only when measurable scale, team ownership or
operational needs justify it.

## 2. Logical architecture

``` mermaid
flowchart TB
  U[Browser / Responsive Web] --> W[Next.js App Router]
  W --> AUTH[Authentication and Session]
  W --> API[Server Actions / Route Handlers]
  API --> APP[Application Services]
  APP --> DOM[Domain Modules]
  DOM --> DB[(Neon PostgreSQL)]
  APP --> OBJ[Object Storage]
  APP --> JOB[Background Job Queue]
  JOB --> MSG[Email / SMS / In-app Notifications]
  APP --> OBS[Logs / Metrics / Error Tracking]
  MC[Main Center Users] --> W
  BU[Branch Users] --> W
```

## 3. Application layers

1.  **Presentation:** Next.js pages, layouts, forms, tables and
    dashboards.
2.  **Transport:** Route handlers and server actions; validate all input
    at the boundary.
3.  **Application:** Use cases such as `ApproveBranch`,
    `RequestStudentTransfer`, `RecordPayment`.
4.  **Domain:** Business rules, entities, policies and state
    transitions.
5.  **Infrastructure:** Neon access, object storage, email/SMS
    providers, queue and logging.

Do not place business rules only in React components or UI conditionals.

## 4. Suggested repository structure

``` text
hams/
├── app/
│   ├── (auth)/
│   ├── (dashboard)/
│   │   ├── main-center/
│   │   └── branch/
│   └── api/
├── src/
│   ├── modules/
│   │   ├── branches/
│   │   ├── students/
│   │   ├── academics/
│   │   ├── attendance/
│   │   ├── examinations/
│   │   ├── finance/
│   │   ├── hrm/
│   │   └── identity/
│   ├── shared/
│   │   ├── auth/
│   │   ├── db/
│   │   ├── permissions/
│   │   ├── validation/
│   │   ├── audit/
│   │   └── observability/
│   └── jobs/
├── drizzle/
│   └── migrations/
├── docs/
├── tests/
├── .env.example
└── package.json
```

## 5. Multi-branch data model

This is one institution, not a multi-customer SaaS product. Branches
share the same database and common master data where appropriate. Each
branch-owned operational record has a branch association. The
application derives allowed branch IDs from the authenticated session
and authorization policy; it never trusts a client-supplied `branch_id`
by itself.

Main Center users can have institution scope. Branch users receive one
or more explicitly assigned branch scopes. Cross-branch reads are denied
by default.

## 6. Main Center versus branch interfaces

-   Main Center workspace: institution overview, branch approvals,
    transfer approvals, user governance, consolidated reports and
    configuration.
-   Branch workspace: local student, academic, attendance, exam, finance
    and HRM operations.
-   Shared components: notifications, profile, help, search and
    audit-aware activity views.

Use route guards for navigation convenience, but enforce permissions
again in every server-side use case and data query.

## 7. Transaction boundaries

Use database transactions for operations that must succeed or fail
together, including: - Approving a transfer and creating the destination
enrollment. - Posting a payment and allocating it to one or more
charges. - Publishing examination results and recording publication
metadata. - Finalizing a payroll period and creating payroll ledger
entries.

For external services, use an outbox/job pattern so database commits do
not depend on email or SMS availability.

## 8. Data consistency and concurrency

-   Use foreign keys, unique constraints and check constraints.
-   Use optimistic concurrency (`version` or `updated_at`) for editable
    high-value records.
-   Use idempotency keys for payment callbacks and retryable requests.
-   Use serializable or explicit row locking only for workflows where
    concurrent updates can cause financial or enrollment inconsistency.
-   Store timestamps in UTC; display local time according to institution
    settings.

## 9. Architectural decisions

  -----------------------------------------------------------------------
  Decision                            Baseline
  ----------------------------------- -----------------------------------
  Application structure               Modular monolith

  Frontend                            Next.js App Router + TypeScript

  Runtime                             Node.js

  Database                            Shared Neon PostgreSQL

  ORM                                 Drizzle ORM

  File storage                        Private S3-compatible object
                                      storage

  Authentication                      Secure managed auth or carefully
                                      implemented session auth

  Background work                     Durable job queue

  API style                           REST-style route handlers initially

  AI                                  Separate, opt-in services after
                                      governance review
  -----------------------------------------------------------------------

------------------------------------------------------------------------

```{=html}
<!-- Source: DATABASE_SCHEMA.md -->
```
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

------------------------------------------------------------------------

```{=html}
<!-- Source: WORKFLOWS.md -->
```
# Core Business Workflows

## 1. Branch application and Main Center approval

``` mermaid
flowchart TD
  A[Branch application submitted] --> B[Status: Pending Approval]
  B --> C[Main Center reviews details]
  C --> D{Decision}
  D -->|Approve| E[Activate branch]
  D -->|Reject| F[Reject with reason]
  E --> G[Provision branch admin and scopes]
  F --> H[Notify applicant]
  G --> I[Branch can begin authorized operations]
```

Rules: - Only Main Center approvers can approve or reject. - A pending
or rejected branch cannot access normal branch operations. - Approval
must record actor, decision, timestamp and reason. - Branch activation
should be a separate explicit state transition. - Branch code must be
unique and never reused after archival.

## 2. Student transfer: Branch A to Branch B

``` mermaid
sequenceDiagram
  participant A as Branch A Admin
  participant H as HAMS
  participant M as Main Center
  participant B as Branch B
  A->>H: Submit transfer request
  H->>H: Validate student, destination and open workflow
  H->>M: Add approval task
  M->>H: Approve or reject with reason
  alt Approved
    H->>B: Notify destination branch
    B->>H: Confirm readiness (if policy requires)
    H->>H: Transactionally close source enrollment
    H->>H: Create destination enrollment
    H->>H: Preserve student identity and history
    H->>A: Notify completed transfer
    H->>B: Notify completed transfer
  else Rejected
    H->>A: Notify rejection and reason
  end
```

Required validations: - Student exists and has an active source-branch
enrollment. - Source and destination branches are different and
active. - No conflicting pending transfer exists. - Destination
program/class availability is checked. - Financial balance is not
silently erased. Outstanding balances remain visible with their original
branch and policy-defined responsibility. - Academic history, attendance
and published results remain linked to the same student identity. - The
approval decision is immutable; correction requires a new authorized
action and audit entry.

Recommended implementation: 1. Start a database transaction. 2. Lock the
student and relevant active enrollment rows. 3. Recheck transfer state
and branch status. 4. Mark source enrollment as transferred with end
date. 5. Create destination enrollment and record the transfer
completion. 6. Write audit/outbox events. 7. Commit. 8. Dispatch
notifications asynchronously.

## 3. Student admission

1.  Branch user opens an admission record.
2.  Validate required identity and guardian fields.
3.  Check possible duplicate using student number and configured
    matching rules.
4.  Create student with institution-wide student number.
5.  Create branch enrollment and class placement.
6.  Generate approved fee charges where policy requires.
7.  Record audit event and send confirmation.

## 4. Attendance

1.  Teacher opens assigned class and scheduled lesson.
2.  System loads currently enrolled students for the session.
3.  Teacher marks present, absent, late or excused.
4.  Server verifies teacher assignment and branch scope.
5.  Save session and records in a transaction.
6.  Corrections require permission, reason and audit event.
7.  Reports aggregate only authorized records.

## 5. Examination and result publication

1.  Exam officer creates exam period, schedule and components.
2.  Academic manager reviews schedule.
3.  Authorized teachers enter marks.
4.  System validates maximum marks and required components.
5.  Results enter `DRAFT` or `SUBMITTED` state.
6.  Reviewer approves and publishes.
7.  Published results become read-only for ordinary users.
8.  Corrections require formal reopen permission, reason and audit log.

## 6. Finance: charge and payment

1.  Authorized finance user creates or confirms a student charge.
2.  Cashier selects student and open charges.
3.  Server calculates outstanding amount from posted allocations.
4.  Cashier records amount, payment method and reference.
5.  Server validates amount, branch scope and idempotency.
6.  Transaction creates payment, allocations and receipt number.
7.  Receipt is generated and audit event written.
8.  Reversal/refund is a separate transaction; original payment remains
    visible.

## 7. HRM and payroll

1.  HR maintains staff and employment assignment.
2.  Attendance and approved leave feed payroll inputs.
3.  Payroll officer prepares a period and reviews exceptions.
4.  Authorized approver approves the payroll batch.
5.  Finalization writes immutable payroll results.
6.  Corrections use adjustment entries in a later period or controlled
    reversal.

## 8. User lifecycle

-   Invite: create account in `INVITED`, send secure expiring
    invitation.
-   Activate: verify identity and set authentication credentials.
-   Assign: grant roles and explicit branch scope.
-   Change: require appropriate administrator, record before/after
    metadata.
-   Suspend: immediately revoke sessions and block new access.
-   Deactivate: retain historical references; do not cascade-delete
    business records.

## 9. State transition policy

Every workflow must define valid states, allowed transitions, permitted
roles, required data, notifications, audit events and retry behavior.
Reject invalid transitions on the server even if the UI hides the
action.

------------------------------------------------------------------------

```{=html}
<!-- Source: RBAC_SECURITY.md -->
```
# Identity, Access Control and Security

## 1. Security model

Use deny-by-default authorization with three checks for every protected
operation:

1.  **Identity:** Is the session valid and the account active?
2.  **Permission:** Does the user have the required action permission?
3.  **Scope:** Does the user have access to this branch and record?

A role name alone is not enough. Roles grant permissions; user branch
scopes constrain where those permissions apply.

## 2. Suggested roles

  -----------------------------------------------------------------------
  Role                    Scope                   Typical permissions
  ----------------------- ----------------------- -----------------------
  Super Admin             Institution             Platform configuration,
                                                  emergency
                                                  administration, all
                                                  approved controls

  Main Center Admin       Institution             Branch approval,
                                                  transfer approval,
                                                  central reports and
                                                  user governance

  Branch Admin            Assigned branch         Local users within
                                                  delegated limits and
                                                  branch operations

  Academic Manager        Assigned branch         Academic setup,
                                                  enrollment and academic
                                                  reports

  Teacher                 Assigned branch/classes Assigned lessons,
                                                  attendance and mark
                                                  entry

  Exam Officer            Assigned branch         Exam setup, marks
                                                  administration and
                                                  result processing

  Finance Manager         Assigned branch         Charges, payment
                                                  review, expenses and
                                                  finance reports

  Cashier                 Assigned branch         Record payments and
                                                  issue receipts

  HR Manager              Assigned branch or      Staff, leave and
                          central HR              payroll preparation

  Student/Guardian        Own permitted records   Read own permitted
                                                  profile, attendance,
                                                  results and balances

  Auditor                 Approved read-only      Reports and audit views
                          scope                   
  -----------------------------------------------------------------------

`Super Admin` should be a very small, protected role. Main Center
business approvers should not automatically receive infrastructure or
secret-management privileges.

## 3. Permission naming

Use explicit permission codes such as: - `branches.view`,
`branches.create`, `branches.approve`, `branches.suspend` -
`students.view`, `students.create`, `students.update`,
`students.transfer.request` - `transfers.approve`, `transfers.reject` -
`attendance.record`, `attendance.correct`, `attendance.report` -
`exams.manage`, `exams.marks.enter`, `exams.results.publish` -
`finance.charges.manage`, `finance.payments.record`,
`finance.payments.reverse` - `hrm.staff.manage`, `hrm.payroll.prepare`,
`hrm.payroll.approve` - `users.manage`, `roles.assign`, `audit.view`,
`reports.export`

Do not let a user assign a role or permission that exceeds the user's
own delegation ceiling.

## 4. Branch isolation

-   Derive branch scope from the server-side session and database
    assignments.
-   Validate scope in every query and mutation.
-   Never accept branch identity from hidden form fields as proof of
    access.
-   Main Center scope is an explicit authorization attribute, not a
    magic branch ID.
-   Ensure exports, search, autocomplete, background jobs and file
    downloads apply identical scope rules.
-   Test direct object reference attacks by changing record IDs in
    requests.
-   Consider PostgreSQL RLS as a secondary control only after testing
    connection pooling and transaction-local context.

## 5. Authentication and sessions

-   Prefer a reputable authentication library/provider with secure
    session management.
-   If passwords are managed by the application, hash using Argon2id
    with current recommended parameters.
-   Use secure, HttpOnly, SameSite cookies; set `Secure` in production.
-   Rotate session identifiers after login and privilege changes.
-   Enforce MFA for Main Center, Super Admin, finance approvers and
    other privileged roles.
-   Rate-limit login, password reset and invitation endpoints.
-   Use single-use, expiring password-reset and invitation tokens.
-   Revoke all sessions when an account is suspended or credentials are
    compromised.

## 6. Application security

-   Validate input with a schema library such as Zod on the server.
-   Use parameterized SQL/ORM queries.
-   Protect state-changing cookie-authenticated requests against CSRF as
    appropriate.
-   Apply output encoding and safe rendering to prevent XSS.
-   Restrict upload type, size and file signature; scan files where
    feasible.
-   Store uploaded documents privately and serve via short-lived signed
    URLs after authorization.
-   Configure security headers and a restrictive Content Security
    Policy.
-   Keep dependencies patched and run dependency/security scanning.
-   Avoid exposing stack traces, secrets or internal identifiers in
    user-facing errors.

## 7. Financial controls

-   Separate payment recording, payment reversal and reconciliation
    permissions.
-   Use immutable posted transactions and compensating reversals.
-   Require unique receipt numbers and idempotency keys.
-   Log all changes to fee schedules, waivers, refunds and expenses.
-   Define dual approval thresholds for large expenses/refunds.
-   Reconcile payment records against cash/mobile-money/bank settlement
    reports.

## 8. Audit logging

Audit events should include: - actor user ID; - branch context, if
applicable; - action and target entity; - timestamp and
request/correlation ID; - reason for sensitive actions; - safe
before/after metadata.

Never log passwords, authentication tokens, full payment credentials or
unnecessary sensitive personal data. Restrict audit-log access and
protect logs from modification. Consider an external append-only log
sink for critical events.

## 9. Privacy and data lifecycle

-   Publish a privacy notice and define lawful purpose for each data
    category.
-   Collect minimum necessary student, guardian and staff information.
-   Restrict sensitive records by role and purpose.
-   Define retention and secure deletion schedules with institutional
    and legal review.
-   Support correction requests while preserving legally required
    financial and audit history.
-   Encrypt backups and storage; control keys separately from data.
-   Establish an incident response process and breach-notification
    decision path.

## 10. Security release checklist

-   [ ] No secrets committed to Git.
-   [ ] HTTPS enforced.
-   [ ] MFA enabled for privileged accounts.
-   [ ] Branch-scope tests pass for every module.
-   [ ] Rate limits and secure session settings configured.
-   [ ] Upload validation and private storage verified.
-   [ ] Audit events cover privileged and financial operations.
-   [ ] Backup encryption and restoration tested.
-   [ ] Dependency and vulnerability scans reviewed.
-   [ ] Production database access limited to required services.

------------------------------------------------------------------------

```{=html}
<!-- Source: CLOUD_DEPLOYMENT.md -->
```
# Cloud Architecture and Deployment Guide

## 1. Target cloud topology

``` mermaid
flowchart TB
  P[Users: Main Center and Branches] --> DNS[DNS + TLS]
  DNS --> CDN[CDN / WAF]
  CDN --> APP[Next.js App on Managed Node Hosting]
  APP --> NEON[(Neon PostgreSQL)]
  APP --> S3[Private Object Storage]
  APP --> Q[Durable Job Queue]
  Q --> WORKER[Node.js Worker]
  WORKER --> MSG[Email / SMS Provider]
  APP --> MON[Monitoring / Error Tracking]
  WORKER --> MON
```

## 2. Cloud components

  -----------------------------------------------------------------------
  Component               Responsibility          Notes
  ----------------------- ----------------------- -----------------------
  App hosting             Next.js web application Choose a provider
                          and Node.js runtime     supporting Node
                                                  runtime, environment
                                                  secrets and deployment
                                                  previews.

  Neon                    Managed PostgreSQL      Use separate
                                                  development, staging
                                                  and production
                                                  projects/branches.

  Object storage          Student/staff           Private bucket,
                          documents, exports and  encryption and signed
                          attachments             URLs.

  Queue/worker            Notifications,          Use durable jobs,
                          scheduled reports and   retries and dead-letter
                          long-running tasks      handling.

  CDN/WAF                 TLS, caching and        Do not cache
                          request filtering       authenticated private
                                                  pages or API responses.

  Monitoring              Errors, logs, metrics   Remove sensitive data
                          and uptime              from telemetry.

  Email/SMS               Invitations and         Keep provider
                          notifications           credentials in secret
                                                  manager.
  -----------------------------------------------------------------------

## 3. Environment strategy

Maintain separate environments: - **Local:** developer machines and
synthetic test data. - **Development:** shared integration environment;
no real student data. - **Staging:** production-like configuration for
acceptance and migration rehearsal. - **Production:** restricted access,
approved release only.

Use separate Neon projects or isolated databases for production and
non-production. Do not use production student data in development. Mask
or synthesize data for testing.

## 4. Neon setup

1.  Create a Neon organization and production project in an appropriate
    region after evaluating latency, availability and data-residency
    requirements.
2.  Create isolated development and staging projects.
3.  Create least-privilege database roles for runtime and migrations.
4.  Store connection strings in the hosting provider's secret manager.
5.  Use pooled connections for serverless/high-concurrency application
    traffic where recommended by Neon.
6.  Use a direct connection for migration jobs if required by the
    migration tooling.
7.  Apply schema changes through version-controlled migrations.
8.  Configure monitoring, compute autoscaling and spend alerts.
9.  Test restore and point-in-time recovery options available on the
    selected plan.

Do not expose database connection strings to browser code. Never prefix
database secrets with `NEXT_PUBLIC_`.

## 5. Environment variables

Example `.env.example` (placeholders only):

``` dotenv
NODE_ENV=development
APP_URL=http://localhost:3000
DATABASE_URL=
DATABASE_URL_DIRECT=
AUTH_SECRET=
OBJECT_STORAGE_ENDPOINT=
OBJECT_STORAGE_BUCKET=
OBJECT_STORAGE_REGION=
OBJECT_STORAGE_ACCESS_KEY_ID=
OBJECT_STORAGE_SECRET_ACCESS_KEY=
EMAIL_PROVIDER_API_KEY=
SMS_PROVIDER_API_KEY=
SENTRY_DSN=
```

Use a secret manager in hosted environments. Rotate credentials when
staff leave, access is compromised or policy requires.

## 6. File storage

-   Keep buckets private by default.
-   Store object key, owner entity, branch, MIME type, file size,
    checksum and uploader in the database.
-   Authorize before generating signed download URLs.
-   Use random object keys; do not expose student names in public URLs.
-   Apply file size/type limits and malware scanning where available.
-   Define lifecycle rules for temporary exports and expired files.
-   Ensure deleted or transferred student records follow the
    institution's retention policy.

## 7. Deployment pipeline

1.  Developer creates a feature branch and pull request.
2.  CI runs lint, type-check, unit tests, integration tests and security
    checks.
3.  Preview deployment is created with isolated test data.
4.  Reviewer approves code and migration.
5.  Staging deploy runs migrations and smoke tests.
6.  Business owner completes acceptance testing.
7.  Production deployment is approved and released.
8.  Monitor errors, latency, database load and critical workflows.
9.  Roll back application code if needed; use forward-fix or a rehearsed
    database rollback plan. Never assume a destructive schema migration
    can be safely rolled back.

## 8. Backup and disaster recovery

-   Enable the appropriate Neon backup/PITR features for the selected
    plan.
-   Export critical data according to an approved schedule to a
    separately protected location.
-   Back up object storage or enable versioning/replication where
    supported.
-   Encrypt backups and restrict restore permissions.
-   Define **RPO** (maximum acceptable data loss) and **RTO** (maximum
    recovery time) with leadership.
-   Perform documented restore drills at least quarterly and after major
    infrastructure changes.
-   Keep a recovery runbook with contacts, credentials access process
    and verification queries.

## 9. Reliability and cost controls

-   Set alerts for database compute, storage, connection saturation and
    hosting usage.
-   Use connection pooling and pagination.
-   Cache only safe, non-sensitive data.
-   Move bulk exports and heavy report generation to background jobs.
-   Set upload quotas and retention policies.
-   Review cloud invoices monthly and configure budget alerts.

## 10. Production readiness

Production launch requires HTTPS, domain/DNS, secrets, backups,
monitoring, incident contacts, access reviews, restore evidence, tested
migrations, rate limits and signed business acceptance.

------------------------------------------------------------------------

```{=html}
<!-- Source: API_DESIGN.md -->
```
# API Design and Application Services

## 1. API conventions

-   Prefix endpoints with `/api/v1`.
-   Use JSON request/response bodies.
-   Validate every request server-side.
-   Use consistent HTTP status codes.
-   Return a correlation/request ID for support.
-   Paginate collection endpoints using cursor or bounded page/limit.
-   Use idempotency keys for payment and retry-sensitive operations.
-   Never trust a client-supplied role, user ID or branch scope.
-   Keep internal database errors out of public responses.

Example success response:

``` json
{
  "data": {
    "id": "resource-uuid",
    "status": "PENDING"
  },
  "meta": {
    "requestId": "request-correlation-id"
  }
}
```

Example error response:

``` json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have permission to perform this action."
  },
  "meta": {
    "requestId": "request-correlation-id"
  }
}
```

## 2. Endpoint catalogue

  ------------------------------------------------------------------------------------------------------
  Method            Endpoint                             Purpose           Required permission
  ----------------- ------------------------------------ ----------------- -----------------------------
  POST              `/branches`                          Submit branch     `branches.create`
                                                         application       

  GET               `/branches`                          List permitted    `branches.view`
                                                         branches          

  GET               `/branches/:id`                      Branch details    `branches.view`

  POST              `/branches/:id/approve`              Approve branch    `branches.approve`

  POST              `/branches/:id/reject`               Reject branch     `branches.approve`

  POST              `/branches/:id/suspend`              Suspend branch    `branches.suspend`

  POST              `/students`                          Register student  `students.create`

  GET               `/students`                          Search permitted  `students.view`
                                                         students          

  GET               `/students/:id`                      Student details   `students.view`

  PATCH             `/students/:id`                      Update permitted  `students.update`
                                                         fields            

  POST              `/students/:id/transfers`            Request transfer  `students.transfer.request`

  POST              `/transfers/:id/approve`             Approve transfer  `transfers.approve`

  POST              `/transfers/:id/reject`              Reject transfer   `transfers.reject`

  POST              `/attendance/sessions`               Create attendance `attendance.record`
                                                         session           

  POST              `/attendance/sessions/:id/records`   Save attendance   `attendance.record`

  POST              `/exams`                             Create exam       `exams.manage`

  POST              `/exams/:id/results/publish`         Publish results   `exams.results.publish`

  POST              `/payments`                          Record payment    `finance.payments.record`

  POST              `/payments/:id/reverse`              Reverse payment   `finance.payments.reverse`

  GET               `/reports/finance`                   Finance report    `reports.finance.view`

  POST              `/users/invitations`                 Invite user       `users.manage`
  ------------------------------------------------------------------------------------------------------

## 3. Use-case service pattern

Example TypeScript pseudocode:

``` ts
type ApproveBranchInput = {
  branchId: string;
  reason?: string;
};

export async function approveBranch(
  actor: AuthenticatedUser,
  input: ApproveBranchInput
) {
  requirePermission(actor, "branches.approve");
  requireMainCenterScope(actor);

  return db.transaction(async (tx) => {
    const branch = await branchRepository.findForUpdate(tx, input.branchId);

    if (!branch) throw new NotFoundError("Branch not found");
    if (branch.status !== "PENDING_APPROVAL") {
      throw new ConflictError("Branch is not pending approval");
    }

    const approved = await branchRepository.approve(tx, {
      branchId: branch.id,
      decidedBy: actor.id,
      reason: input.reason
    });

    await auditRepository.record(tx, {
      actorUserId: actor.id,
      action: "branch.approved",
      entityType: "branch",
      entityId: branch.id
    });

    await outboxRepository.enqueue(tx, {
      type: "branch.approved",
      aggregateId: branch.id
    });

    return approved;
  });
}
```

The pseudocode is illustrative. Implement typed errors, transaction-safe
repositories and validated input before use.

## 4. API versioning and documentation

Use OpenAPI to document public/internal endpoints. Keep breaking changes
behind a new API version. Generate client types where practical.
Document permission, branch-scope behavior, validation, response codes
and idempotency requirements for each endpoint.

------------------------------------------------------------------------

```{=html}
<!-- Source: IMPLEMENTATION_ROADMAP.md -->
```
# Implementation Roadmap

## 1. Delivery approach

Build HAMS in controlled phases. Complete the foundation and security
model before adding high-risk financial and cross-branch workflows. Each
phase ends with a working, testable increment and business sign-off.

## 2. Proposed phases

  -----------------------------------------------------------------------
  Phase             Focus             Key deliverables  Exit criteria
  ----------------- ----------------- ----------------- -----------------
  0                 Discovery and     Process maps,     Business owners
                    policy            grading/fee/HR    approve scope and
                                      policies, user    policies
                                      journeys,         
                                      requirements      
                                      baseline          

  1                 Engineering       Repo, Next.js,    CI green; staging
                    foundation        TypeScript, CI,   connected
                                      environments,     securely
                                      Neon, migrations, 
                                      logging           

  2                 Identity and      Login, sessions,  Permission and
                    governance        users, roles,     isolation tests
                                      permissions,      pass
                                      branch scopes,    
                                      audit             

  3                 Main Center and   Branch            Only Main Center
                    branches          applications,     can approve
                                      approval,         branches
                                      activation,       
                                      suspension,       
                                      central dashboard 

  4                 Student and       Admissions,       Student lifecycle
                    academics         profiles,         works end-to-end
                                      academic years,   
                                      programs,         
                                      classes,          
                                      subjects,         
                                      enrollments       

  5                 Attendance and    Lesson/session    Validated class
                    examinations      attendance,       and student
                                      exams, marks,     reports
                                      grading,          
                                      publication       

  6                 Finance           Fees, charges,    Finance totals
                                      payments,         reconcile;
                                      receipts,         immutable
                                      reversals,        transactions
                                      expenses,         
                                      reconciliation    
                                      reports           

  7                 HRM               Staff,            HR role and
                                      departments,      payroll controls
                                      leave,            pass
                                      attendance,       
                                      payroll           
                                      preparation and   
                                      approval          

  8                 Student transfers Transfer          Cross-branch
                                      requests, central transfer tests
                                      approval,         pass
                                      transactional     
                                      migration,        
                                      history           

  9                 Reporting and     Dashboards,       Business
                    launch            exports,          acceptance and
                                      training, restore production
                                      drill, security   checklist
                                      review            complete

  10                Optimization and  Data quality,     Governance and
                    AI                analytics, AI     measurable pilot
                                      pilot with human  approval
                                      review            
  -----------------------------------------------------------------------

## 3. Suggested sprint sequence

Use two-week sprints as a planning assumption, not a fixed commitment.

-   Sprint 1: requirements refinement, wireframes, repository and CI.
-   Sprint 2: database baseline, authentication and session management.
-   Sprint 3: roles, permissions, branch scope and audit framework.
-   Sprint 4: branch application and Main Center approval.
-   Sprint 5: student admission and profile.
-   Sprint 6: academic years, classes, subjects and enrollment.
-   Sprint 7: lessons and attendance.
-   Sprint 8: examination setup and mark entry.
-   Sprint 9: grading, review and publication.
-   Sprint 10: fee plans, student charges and payment posting.
-   Sprint 11: receipts, reversals, expenses and reconciliation.
-   Sprint 12: staff, leave and payroll preparation.
-   Sprint 13: transfer request and central approval.
-   Sprint 14: transfer completion, reporting, hardening and release
    rehearsal.

Actual duration depends on team size, integrations and policy
complexity.

## 4. Workstream ownership

  Workstream                  Accountable owner
  --------------------------- ----------------------------------------
  Product scope and policy    Product owner / institution leadership
  Academic rules              Academic manager
  Finance rules               Finance manager
  HRM rules                   HR manager
  UX and accessibility        Product designer
  Architecture and database   Technical lead
  Security and operations     DevOps/security lead
  Quality and acceptance      QA lead + module owners

## 5. Definition of done

A feature is done when: - Acceptance criteria are met and
demonstrated. - Server-side validation and authorization are
implemented. - Branch scope is enforced for reads, writes, exports and
jobs. - Database constraints and migration are reviewed. - Unit and
integration tests pass. - Audit events exist for sensitive actions. -
Loading, empty, error and success states are implemented. -
Accessibility and responsive behavior are checked. - User documentation
and support notes are updated. - No critical/high unresolved security
issue remains.

## 6. Release strategy

Use feature flags for incomplete modules. Pilot with one selected branch
and trained users, then expand to additional branches after data quality
and support processes are stable. Keep a rollback plan and avoid
simultaneous high-risk schema changes during peak academic or finance
periods.

## 7. Initial backlog priorities

**P0:** Authentication, user/role management, branch scope, audit logs,
branch approval, student registry, database migrations, backups.

**P1:** Academics, attendance, examinations, finance, transfer workflow.

**P2:** HRM, parent/student portal, advanced reporting, notification
integrations.

**P3:** AI-assisted insights, mobile apps, advanced integrations and
automation.

------------------------------------------------------------------------

```{=html}
<!-- Source: TESTING_QA.md -->
```
# Testing and Quality Assurance

## 1. Test pyramid

-   Unit tests: domain rules, calculations, state transitions and
    permission policies.
-   Integration tests: repositories, transactions, constraints and API
    handlers against an isolated PostgreSQL database.
-   End-to-end tests: complete user journeys in a browser.
-   Security tests: authorization bypass, branch isolation, injection,
    CSRF/XSS, upload validation and session behavior.
-   Performance tests: high-volume lists, dashboard queries, attendance
    entry and report generation.
-   Recovery tests: backup restoration and deployment rollback
    rehearsal.

## 2. Critical test scenarios

### Branch governance

-   Pending branch cannot access operational modules.
-   Branch Admin cannot approve or reject a branch.
-   Main Center approver can approve and decision is audited.
-   Suspended branch users cannot create new operational records.

### Branch isolation

-   Branch A user cannot view Branch B student by direct ID.
-   Branch A user cannot export Branch B records.
-   Search, autocomplete, reports and background jobs respect scope.
-   Main Center access works only for users with explicit
    institution-level permissions.

### Student transfer

-   Reject transfer if source enrollment is missing or destination is
    inactive.
-   Prevent duplicate pending transfers.
-   Reject unauthorized approval.
-   Concurrent approvals cannot create two active enrollments.
-   Transfer preserves student number, results and history.
-   Rejection leaves the original enrollment unchanged.
-   Financial balance remains traceable according to policy.

### Finance

-   Payment amount must be positive and currency valid.
-   Retry with same idempotency key does not duplicate payment.
-   Allocations cannot exceed payment or charge balance.
-   Reversal preserves original payment and records actor/reason.
-   Receipt number is unique.
-   Reports reconcile with posted transactions.

### Examinations

-   Marks cannot exceed maximum.
-   Unapproved users cannot publish.
-   Published results cannot be edited without controlled reopen.
-   Grade calculation matches approved grading policy.

## 3. Data and test environments

Use synthetic student/staff data. Never copy live personal records to
development. Create fixtures for multiple branches, roles, terms,
students, charges and transfers.

## 4. Release gates

-   All critical workflows pass.
-   No unresolved critical/high vulnerability.
-   Database migration rehearsed on staging.
-   Backup restore test documented.
-   Performance within agreed targets.
-   Business owners sign off.
-   Support team has runbooks and escalation contacts.

------------------------------------------------------------------------

```{=html}
<!-- Source: OPERATIONS_AI_ROADMAP.md -->
```
# Operations, Support and Future AI Roadmap

## 1. Day-to-day operations

-   Monitor application uptime, API latency, error rate and job
    failures.
-   Monitor Neon compute, storage, connection count and slow queries.
-   Review failed notification and export jobs.
-   Review privileged actions and suspicious login activity.
-   Conduct periodic user access reviews.
-   Reconcile finance data at the institution's approved cadence.
-   Apply dependency updates through tested release pipelines.

## 2. Incident management

Define severity levels, response owners and communication channels. A
security incident should trigger containment, credential/session
revocation where needed, evidence preservation, impact assessment,
recovery and a documented post-incident review.

## 3. Support model

-   Level 1: account access, navigation and common user questions.
-   Level 2: branch workflow and data correction issues.
-   Level 3: application, database, infrastructure and security issues.

All support changes to sensitive records must use approved workflows and
be auditable. Avoid direct production database edits except under a
documented emergency procedure.

## 4. Future AI roadmap

AI is a later capability, not a prerequisite for the core system.

### Stage A --- Data readiness

-   Standardize student, attendance, exam and finance data.
-   Establish data quality rules and missing-data reports.
-   Define role-based access for analytics datasets.
-   Establish privacy, retention and AI-use policies.

### Stage B --- Read-only assistance

-   Natural-language summaries of authorized reports.
-   Search assistance over approved institutional documents.
-   Drafting routine administrative reports.
-   Explainable trend summaries with links to source records.

### Stage C --- Predictive support

-   Attendance-risk indicators.
-   Early academic support signals.
-   Enrollment and resource forecasting.
-   Finance collection forecasting.

Predictions must be presented as decision support, not definitive
labels. Staff must review outputs and be able to challenge them.

### Stage D --- Carefully governed automation

-   Automate low-risk administrative tasks only after evaluation.
-   Require human approval for decisions affecting students, staff,
    fees, grades or access.
-   Log model/version, input provenance, output, reviewer and final
    action.
-   Monitor bias, accuracy, drift and harmful outcomes.

## 5. AI safety and privacy requirements

-   Do not send identifiable student, guardian or employee data to an AI
    provider without approved legal, privacy and contractual review.
-   Minimize or pseudonymize data before processing.
-   Enforce the same branch and role permissions in AI retrieval as in
    the core application.
-   Do not allow a model to directly approve transfers, alter marks,
    waive fees, hire staff or change payroll.
-   Provide citations or source references for factual summaries where
    possible.
-   Define retention and deletion behavior for prompts and outputs.

## 6. Future integrations

Potential integrations include SMS/email gateways, mobile money/banking
reconciliation, accounting exports, identity providers, learning
management tools and mobile apps. Each integration needs an owner,
security review, data mapping, failure handling and reconciliation plan.

------------------------------------------------------------------------

```{=html}
<!-- Source: ARCHITECTURE_DECISIONS.md -->
```
# Architecture Decision Records

## ADR-001: Single institution with multiple branches

**Status:** Accepted

**Decision:** HAMS represents one institution. Branches are
organizational units within the institution.

**Rationale:** The confirmed operating model is one institution with
multiple branches. This avoids unnecessary multi-tenant complexity.

**Consequences:** Shared institution-level identity and master data;
branch-owned records must be scoped. A future multi-institution product
would require a separate tenant model and security review.

## ADR-002: Shared Neon PostgreSQL database

**Status:** Accepted

**Decision:** All branches use one shared Neon PostgreSQL database.

**Rationale:** Centralized reporting, consistent student identity and
controlled transfers are easier with a shared relational database.

**Consequences:** Every branch-owned record must have reliable branch
association and server-enforced authorization. Indexing and connection
management are important.

## ADR-003: Main Center controls approvals

**Status:** Accepted

**Decision:** Main Center is the sole approval authority for branch
activation and student transfers.

**Rationale:** The institution requires centralized governance.

**Consequences:** Approval permissions are restricted to designated Main
Center users. Every decision is audited and must include a traceable
state transition.

## ADR-004: Modular monolith for initial release

**Status:** Recommended baseline

**Decision:** Build one Next.js/Node.js deployable application with
clear domain modules.

**Rationale:** Simpler transactions, deployment and operations for an
initial product.

**Consequences:** Maintain module boundaries and extract services only
when justified by evidence.

## ADR-005: AI is a later, governed capability

**Status:** Accepted

**Decision:** AI is not included in critical workflows at initial
launch.

**Rationale:** Reliable structured data, access governance and privacy
controls must come first.

**Consequences:** Design clean domain events and analytics-ready data,
but require human review for future AI-supported decisions.
