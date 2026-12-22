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
