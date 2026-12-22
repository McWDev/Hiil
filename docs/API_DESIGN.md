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
