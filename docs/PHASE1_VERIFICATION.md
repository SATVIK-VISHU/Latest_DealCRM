# Phase 1 verification — 18 December 2026

- Next.js production build passed, including type checking and static generation.
- TypeScript, JavaScript syntax check and four identity unit tests passed.
- Applied both migrations to a separate local PostgreSQL test database.
- PostgreSQL test passed for cross-tenant foreign-key rejection and transaction rollback.
- Production-server API checks passed for login, unauthenticated access, viewer denial, forbidden workspace switching, forged workspace cookie, origin protection, custom profile creation and audit, self-deactivation protection, single-use invitations, session expiration, membership deactivation and logout.

The isolated database dealcrm_security_test_7bb8eaa46d remains available for inspection. The application database dealcrm was not modified by these tests.

These checks cover the tested Phase 1 paths. They do not replace a penetration test, load testing, or Phase 2 authorization tests once deal mutations are implemented.

## Repeating locally

Run npm run build first. Set RUN_HTTP_SECURITY_TESTS=yes in PowerShell and run npm run test:postgres:local. The helper creates a new uniquely named local test database and retains it. It requires PostgreSQL create-database privileges and psql on PATH or PSQL_PATH pointing to the executable. Remove the environment variable afterward.
