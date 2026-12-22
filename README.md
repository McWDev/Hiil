# Hiil Aid Management System (HAMS)

Multi-branch education management platform — Next.js, Node.js, Neon PostgreSQL.

Project specification lives in [`docs/`](docs/README.md).

## Development

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev                  # http://localhost:3000
```

## Roles and permissions

Roles and permissions are defined in `src/modules/identity/rbac/catalog.ts` and
copied into the database with:

```bash
npm run db:seed                                    # sync roles/permissions (safe to re-run)
npm run db:seed -- --grant <username> SUPER_ADMIN  # bootstrap the first administrator
```

Institution roles (Super Admin, Main Center Admin, Auditor) apply to every
branch and only work on Main Center accounts. Branch roles apply only to the
branches assigned to the user. An account with no role can sign in and change
its password, nothing else.

## Users

Administrators manage accounts under **Settings → Users** (`/settings/users`):

- **Invite**: creates the account as *Invited* and shows a one-time link
  (valid 72 hours) to send to the person, who opens it and sets a password.
  Set `APP_URL` so links point at the right address.
- **Roles and branches**: each role lists which roles its holders may assign
  (`delegates` in the catalogue): Super Admin → Main Center Admin → Branch
  Admin → branch staff. Branch Admins work only inside their own branches.
- **Suspend / deactivate / reactivate**: suspending signs the person out
  everywhere immediately. Every change is audited with before/after values.
- **Password reset link**: a 24-hour one-time link for people who forgot their password.

**Settings → Roles** (`/settings/roles`) shows what each role can do, who it can
appoint and how many people hold it, plus a permission comparison table. It
warns Super Admins if the database no longer matches the catalogue.

## Branches

**Branches** (`/branches`) holds the branch lifecycle:

```
Pending approval ─approve→ Approved ─activate→ Active ⇄ Suspended
        └─reject→ Rejected          (any but pending) ─archive→ Archived
```

- Anyone with *Submit branch applications* (Main Center staff, Branch Admins)
  can apply. The applicant sees their application and may edit it while it is pending.
- Only Main Center approves, rejects, activates, suspends and archives. A reason
  is required to reject, suspend or archive, and every step is kept in the
  branch's history.
- Assign staff to an *Approved* branch in Settings → Users, then activate it.
  Branch roles only work in **Active** (full) and **Suspended** (view-only) branches;
  pending, approved, rejected and archived branches grant nothing.
- Codes are never reused, and a branch can only be archived once its users,
  active enrollments and staff have been moved out.

## Checks and tests

```bash
npm run lint        # ESLint
npm run typecheck   # route types + TypeScript
npm test            # fast unit tests (no database)
npm run test:db     # integration tests against DATABASE_URL in .env.local
npm run test:all    # both
```

The database tests create uniquely named rows (`zz_t_…`, `ZZT…`) and delete
them afterwards. Point `DATABASE_URL` at a Neon development branch, never at
production.

## Security baseline

- Argon2id password hashing; database sessions storing only a SHA-256 token hash
- Account lockout (5 failures → 15 min), per-IP sign-in limit, audit log of every attempt
- Change password at `/account/password`: re-checks the current password, signs out every other device
- Security headers and a Content Security Policy on every route (`src/shared/http/security-headers.ts`)

On Windows PowerShell, use `npm.cmd` if `npm` is blocked by the execution policy.
