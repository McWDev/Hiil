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
