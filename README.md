# Hiil Aid Management System (HAMS)

Multi-branch education management platform — Next.js, Node.js, Neon PostgreSQL.

Project specification lives in [`docs/`](docs/README.md).

## Development

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev                  # http://localhost:3000
```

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
