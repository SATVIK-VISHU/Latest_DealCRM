# Deal Workspace

Phase 1 uses PostgreSQL, Prisma 6 and the authenticated Next.js application. The legacy JSON server is disabled. Deal mutations, reporting and enrichment will be delivered in later phases. Existing deal records can be viewed within the active workspace's permissions.

## Local setup

Use Node.js 22.6+ (Node 24 recommended) and a new PostgreSQL database.

1. Run npm install.
2. Copy .env.example to .env and set DATABASE_URL to the pooled runtime connection and DIRECT_DATABASE_URL to the direct migration connection. Set APP_URL to the exact application origin, for example http://localhost:3000.
3. Run npm run db:generate.
4. Review prisma/migrations and docs/PHASE1_SCHEMA_DIFF.md. On the new database run npm run db:deploy.
5. Set SEED_ADMIN_EMAIL, SEED_ADMIN_NAME and a unique SEED_ADMIN_PASSWORD of 12–128 characters in .env. Run npm run db:seed. The seed refuses to overwrite an existing organization or user. Remove the seed password from .env afterward.
6. Run npm run dev and sign in at http://localhost:3000.

Never run the baseline against an existing application database without a reviewed schema diff and backup. No JSON data is imported automatically. See the schema review for mapping requirements.

## Identity management

Open Team & permissions to manage members, teams and permission profiles. Invitations produce a single-use link that the administrator must share securely with the intended recipient. Links expire after 72 hours. Users with existing accounts must supply their existing password. The account page provides workspace switching, default currency and session sign-out controls.

System presets are protected. Custom profiles cannot grant permissions beyond the administrator's own access. Server services enforce membership and permissions. Production requires HTTPS and an exact APP_URL.

## Verification

Run npm test, npm run lint, npm run typecheck and npm run build. The unit tests cover permission scopes and password hashing. Database integration tests require a separate disposable PostgreSQL test database.

## Vercel

Configure DATABASE_URL, DIRECT_DATABASE_URL and APP_URL in the appropriate Vercel environment. Generate Prisma Client during installation and run reviewed migrations separately against the intended database. Bootstrap the first workspace through a trusted administrative environment. Use a separate database for previews. Never expose seed passwords or connection strings through NEXT_PUBLIC variables.

The application is not ready for production sign-off until PostgreSQL integration, authorization and browser acceptance tests pass in staging.
