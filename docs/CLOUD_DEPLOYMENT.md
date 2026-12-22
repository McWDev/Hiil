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
