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
