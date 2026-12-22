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
