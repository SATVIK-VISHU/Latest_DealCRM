# Deal Workspace

A light, Apollo-inspired sales workspace using the supplied INK IT Solutions logo.

## Run locally

Requires Node.js 20 or later.

```sh
npm run dev
```

Open http://localhost:3000. The dependency-free local server serves the workspace and API. Changes are persisted in `data.json`, created on the first write. Set `PORT` to use another port.

## Available interactions

- Deal table and board, search, stage filters, sorting, and CSV import
- Create and edit deals, move stages using the board or stage selector
- Deal workspace with activity log, tasks, contacts and change history
- Overview, forecast and analytics summaries
- Basic workspace settings and workspace search

CSV columns are `name,company,amount,stage,owner,close`. Stage is a zero-based index.

## Architecture status

The local runtime is a single-user prototype using a JSON file. It does not implement authentication, tenant isolation, role enforcement, PostgreSQL persistence, durable enrichment, production automation, custom-field validation, or the complete reporting and concurrency contracts in the specifications. Do not expose it publicly or use it for sensitive data.

A Next.js App Router shell and API adapters are included. Run `npm run dev:next` for that runtime where child processes are permitted. It currently shares the local JSON service. The Prisma schema and additional SQL constraints were extracted from the architecture PDF for future database integration. The SQL file contains additions to a generated baseline, not a complete executable migration. No database migration has been applied.

## Verification

```sh
npm test
npx tsc --noEmit
npm run build
```

The local domain tests exercise creation, stage changes, task persistence and input validation. Next.js builds require permission to spawn child processes. Prisma validation may download its platform engine.

## Vercel preview

Import the repository into Vercel and select the Next.js framework preset.
Use `npm run build` as the build command. The deployed preview is read-only
and displays seeded sample data. Vercel does not provide durable writable
project storage, so saving changes requires a database integration.
Authentication and tenant isolation are also required before using real data.
