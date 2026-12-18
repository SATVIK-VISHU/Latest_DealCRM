# Phase 2 verification

## Implemented

- Tenant-scoped pipeline administration, default selection, team visibility, stage ordering and impact preview.
- Deal creation, edits, owner assignment, pipeline moves, close/reopen, archive, audit, stage intervals and outbox events.
- Optimistic versions and idempotency for create and transition.
- Decimal amounts, workspace exchange rates and reporting currency snapshots.
- Filtered list and board, cursor pagination, saved views, column configuration, CSV mapping/preview and scoped export.
- Company quick add, company/contact directories, contact linking, activities, tasks and typed custom fields.

## Verification

- Prisma Client generation and migration deployment passed against a disposable local PostgreSQL database.
- Production build, TypeScript, JavaScript syntax checks and UI rendering smoke checks passed.
- PostgreSQL HTTP integration checks passed for tenant isolation, scoped permissions, concurrent edits, idempotent creation, domain deduplication, lifecycle, stage history, currency precision, pipeline reordering, ownership, tasks and saved views.

Run npm run build, then npm run test:phase2:local. The helper creates and retains a uniquely named localhost test database. Run npm run test:phase2:ui for the offline rendering smoke checks.

## Deployment

Apply the new Prisma migrations to the target database before serving the updated application. Use the direct connection for migration deployment and keep credentials outside Git. A browser visual review and hosted Phase 2 integration checks remain to be performed. The offline UI checks do not replace a real browser test.
