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
