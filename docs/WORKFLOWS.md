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
