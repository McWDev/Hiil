# Hiil Aid Management System (HAMS)

**Professional Project Documentation & Implementation Blueprint**

  Attribute           Decision
  ------------------- ---------------------------------------------------
  Project             Hiil Aid Management System
  Acronym             HAMS
  Product domain      Education institution and multi-branch management
  Operating model     One institution, multiple branches
  Governance          Central Main Center
  Database            One shared Neon PostgreSQL database
  Application         Next.js + Node.js
  Deployment          Cloud-hosted
  Future capability   AI-assisted analytics and automation

## 1. Purpose

HAMS is a centralized, cloud-based platform for managing the academic,
administrative, financial, and human-resource operations of one
education institution operating multiple branches. Each branch performs
its authorized daily work while the Main Center controls institutional
configuration, branch activation, cross-branch transfers, access
governance, and consolidated reporting.

The project name is retained as supplied. The initial product scope is
an education-management platform; any humanitarian-aid case management
functionality should be treated as a separately specified future module
rather than assumed.

## 2. Documentation map

-   `PROJECT_CHARTER.md` --- vision, scope, stakeholders, outcomes and
    assumptions.
-   `FUNCTIONAL_REQUIREMENTS.md` --- functional requirements and
    acceptance criteria.
-   `SYSTEM_ARCHITECTURE.md` --- application, domain and deployment
    architecture.
-   `DATABASE_SCHEMA.md` --- PostgreSQL data model and representative
    SQL.
-   `WORKFLOWS.md` --- branch approval, student transfer and daily
    operations.
-   `RBAC_SECURITY.md` --- roles, permissions, isolation and security
    controls.
-   `CLOUD_DEPLOYMENT.md` --- hosting, storage, environments, backup and
    recovery.
-   `API_DESIGN.md` --- API conventions and endpoint catalogue.
-   `IMPLEMENTATION_ROADMAP.md` --- phased delivery plan and definition
    of done.
-   `TESTING_QA.md` --- testing strategy and release gates.
-   `OPERATIONS_AI_ROADMAP.md` --- monitoring, support and future AI
    roadmap.

## 3. Non-negotiable design principles

1.  One institution owns the platform; branches are organizational
    units, not separate tenants.
2.  Branch-owned records carry a `branch_id` and are scoped on the
    server.
3.  The Main Center is the sole authority for branch approval and
    student-transfer approval.
4.  Student identity is stable across transfers; transfer history is
    append-only.
5.  Financial transactions are auditable and must not be silently
    overwritten or deleted.
6.  Authentication is not authorization: every protected action checks
    permissions and branch scope.
7.  All important administrative actions are recorded in an audit log.
8.  AI is excluded from the first release's critical decision paths; it
    is introduced only after data quality, governance and human review
    are established.

## 4. Recommended stack

-   Next.js App Router with TypeScript for the web application.
-   Node.js runtime for server-side application services and API
    handlers.
-   Neon PostgreSQL as the managed relational database.
-   Drizzle ORM (recommended) for typed schema and migrations, with
    parameterized SQL where appropriate.
-   Object storage compatible with S3 for documents and exports.
-   Managed identity/session solution or secure database-backed
    sessions.
-   Background job provider for notifications, report generation and
    scheduled tasks.
-   Centralized error tracking, logs and uptime monitoring.

## 5. How to use this blueprint

Treat this documentation as the baseline specification. Before
implementation, confirm institution-specific policies such as grading
scales, fee rules, academic calendar, payroll rules, data-retention
periods and approval delegation. Record approved changes in an
architecture decision record (ADR). Do not put production secrets in
source control or Markdown files.
