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
