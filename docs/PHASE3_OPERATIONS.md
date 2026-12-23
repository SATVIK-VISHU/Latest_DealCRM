# Phase 3 operations

## Runtime

The Next.js application writes events in the same transaction as deal changes. Run a separate persistent Node 24 worker against the same database using npm run worker. npm run worker:once drains currently available work and is useful for local checks. Scheduled retries require subsequent runs. A Vercel web deployment alone does not keep this worker running.

Set DATABASE_URL and DIRECT_DATABASE_URL securely on the worker host. WORKER_CONCURRENCY defaults to 2 and is bounded to 1–8. WORKER_FX_ENABLED=false disables ECB refreshes. The worker scans open deals hourly, emits a daily health event and emits one approaching-close event per close date within seven days. Run at least one worker continuously for timely alerts and workflows. Multiple workers can claim work concurrently.

## Database rollout

Back up the target database, review prisma/migrations/202612180003_phase3/migration.sql and run npm run db:deploy with the direct connection configured for the intended environment. Then deploy the web application and worker with matching code. Use a separate staging database first. Never commit .env files. Production deployment and migration are separate operations.

## Enrichment

Quick Add with a domain queues an HTTPS website fetch after commit. The worker validates all resolved addresses, pins the selected address for each connection, revalidates redirects and limits response size and time. Deploy the worker with network-level egress restrictions blocking private, loopback, link-local and cloud metadata networks. This implementation uses HTML metadata only and does not run browser scripts. Failed or unavailable results are visible in deal enrichment history. Authorized deal editors can request another generation. Manually designated fields are preserved.

## Health

Open deals start at 100. Subtract 25 for exceeding the configured stage threshold, 20 for a missing next step, 30 for an overdue close date and 15 for fewer than two linked contacts. Scores are clamped to 0–100. Closed or archived deals resolve open alerts. Alerts retain their history. The worker checks owner access before sending a notification.

## Currency and reporting

ECB reference rates are fetched over HTTPS from the published daily XML feed. Refresh runs are recorded and retried after failures. Reference dates older than seven days are rejected. Manual workspace rates are supported and their provenance is retained. Unsupported pairs fail explicitly. New or financially edited deals snapshot the rate and round money to four decimal places using half-up rounding. Changing the reporting currency requires explicit confirmation and revalues existing deals using available rates in one transaction, recording prior values in audit logs. Workspaces with over 2,000 deals require an assisted migration.

Reports use UTC. Closed cohorts use actual close time, open forecasts use revised close date when present and otherwise expected close date. Win rate is won divided by won plus lost, with no denominator shown as N/A. Weighted forecast excludes omitted deals. Stage dwell uses completed history intervals, including re-entry. Quotas retain their own currency. Report drill-down applies the same permissions, period and filters.

## Automation

Draft rules accept up to ten AND conditions and five ordered actions. Supported actions create a task for the deal owner or send an in-app notification to that owner. Preview counts visible matching deals. Publishing and replay require separate permissions. Each event snapshots active rule versions. Disabled or changed rules and revoked publisher access prevent execution. Effects and acknowledgement commit together, with unique action keys. Failed events retry with jitter and enter dead-letter state after the attempt limit. Authorized admins can replay dead events from Automation.

## Operations and verification

Organization shows queue counts and the latest ECB refresh for authorized administrators. Alert externally on growing pending queues, dead events, failed refreshes and worker downtime. Retain database backups and configure worker process supervision. Replay only after investigating the failure.

Run npm run test:phase3, npm run test:phase3:ui, npm run lint, npm run typecheck and npm run build. With a local PostgreSQL administrator connection in .env, npm run test:phase3:local creates and retains a disposable local database, applies migrations and checks the worker and API. Run the production build first. This helper refuses non-local hosts. Test databases can be removed manually after inspection.
