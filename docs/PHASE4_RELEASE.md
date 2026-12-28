# Release security and operations

## Threat model

| Surface | Main risk | Control and remaining action |
| --- | --- | --- |
| Sign-in and sessions | Credential guessing, stolen sessions, CSRF | Scrypt password hashes, hashed session tokens, HTTP-only secure cookies in production, origin checks, database-backed throttling. Use HTTPS and rotate credentials after exposure. |
| Tenancy and permissions | Cross-workspace reads or changes, privilege escalation | Resolve active membership on each request, scoped queries, composite tenant foreign keys, capability checks and admin protection. Test with two staging tenants after every release. |
| CSV exports | Data exfiltration, spreadsheet formulas | Require export permission and intersect its scope with view scope. Limit rows, validate selected fields, escape formulas, throttle downloads. Treat downloaded files as confidential. |
| Website enrichment | SSRF, redirect attacks, DNS rebinding, excessive requests | Validate and pin public addresses, revalidate redirects, enforce size and time limits. Restrict worker network egress to public HTTPS with infrastructure controls. No browser scripts run. |
| Worker and scheduler | Secret leakage, replay, duplicate effects | Bearer secret with constant-time comparison, leased claims, idempotent actions and retry limits. Keep secrets in the hosting secret store and rotate on exposure. |
| Browser | Script injection, framing | Escape user content, restrict CSP and framing, set secure headers. Existing inline handlers require `unsafe-inline`. Migrate handlers to listeners before removing it. |

Request bodies are size limited and validated. Commands and exports have per-user workspace limits. Error responses and operational logs avoid raw credentials. Audit records remain in PostgreSQL and are not automatically deleted. Agree retention and legal requirements before enabling any purge. Restrict access to backups and audit data. Monitor table growth.

## Deployment sequence

1. Create an isolated staging Neon branch or database. Set its pooled `DATABASE_URL`, direct `DIRECT_DATABASE_URL` and matching `APP_URL` in the Vercel Preview environment. Keep production credentials out of previews and Git.
2. Back up production and verify the restore procedure. Review migration SQL and compatibility with the previous application version. Run `npm run db:deploy` using the intended direct connection before releasing compatible code.
3. Deploy the Next.js app to Vercel. Set `CRON_SECRET` to a random secret of at least 32 bytes. Set `APP_URL` to the exact HTTPS production origin. Redeploy after changing environment variables.
4. For the initial release, use the daily Vercel Cron schedule. The owner accepts that queued work can wait until the next daily run to stay within the current free hosting setup. Verify a successful scheduled invocation after deployment. A supervised worker using `npm run worker` and `Dockerfile.worker` remains available for a future release if faster processing is needed. Configure restart on failure, runtime secrets and restricted network egress if hosting it.
5. Run staging smoke checks for sign-in, scoped deal creation, stage changes, reporting, exports and worker processing. Obtain sign-off before promoting production.

## Monitoring

`GET /api/health` checks process liveness. `GET /api/health/ready` requires the worker bearer secret and checks database access, queue lag, expired leases, dead events, failed enrichment and ECB freshness. It returns 503 when degraded. The 26-hour queue and 30-hour FX thresholds are provisional for a daily schedule. Tighten them after agreeing service targets for the continuous worker.

Configure an external monitor to call readiness and alert on non-200 responses. A trusted scheduled process can run `npm run health:check` with `HEALTH_READY_URL` set to the HTTPS readiness endpoint and `CRON_SECRET` set in its secret store. Optional `HEALTH_ALERT_WEBHOOK` receives a minimal failure message. Test alert delivery and configure the host to alert on nonzero exit or missing runs. Monitor Vercel error rates and worker process restarts separately. Never put the bearer token in a URL or log.

## Incident and rollback

1. Check readiness, worker logs, queue counts and the latest FX refresh. Limit access to logs and redact secrets. Pause a faulty worker or workflow if it is producing incorrect effects.
2. Roll back the Vercel application to the last compatible deployment. Roll back the worker image to a version compatible with the expanded schema. Do not automatically reverse migrations or overwrite production data.
3. If data recovery is necessary, restore a backup into a separate database, verify counts and integrity, then plan an approved cutover. Record the incident and replay failed jobs only after checking idempotency and permissions.

## Recovery rehearsal

Run `npm run test:phase4:rehearsal` with a localhost PostgreSQL administrator connection in `.env`. The script creates two uniquely named disposable databases, deploys migrations, generates synthetic tenants, measures queries, dumps and restores data, runs forward migrations and removes the databases. Install `psql`, `pg_dump` and `pg_restore` or set `PG_BIN`. This does not verify your managed provider's backup retention or point-in-time recovery. Rehearse those separately in a disposable hosted branch.

To test application rollback compatibility, set `PHASE4_ROLLBACK=yes` before the rehearsal. The script builds the committed baseline from `PHASE4_BASELINE_REF` or `HEAD`, starts it against the restored disposable database, and checks sign-in and deal reads. Choose the actual previous release commit when running this after a new commit. The rehearsal requires Git and tar.

## Local verification record

- Production build, TypeScript, JavaScript syntax checks and unit tests passed.
- PostgreSQL integration, authorization, concurrency, worker and reporting checks passed on disposable databases.
- Backup and restore preserved 11,100 synthetic deals. Forward migration and the committed baseline application's sign-in and deal read passed against the restored database.
- At 10,000 deals, one local run measured query p95 of 13 ms for list, 19 ms for search and 21 ms for board/report aggregation. These are ten-sample database measurements, not production latency guarantees.
- The production dependency audit reported zero known vulnerabilities at the time of review.
- Responsive deal screenshots and dialog keyboard/accessibility-tree checks passed. Manual screen-reader review and hosted release sign-off remain open.

## Decisions requiring an owner

- Choose identity and invitation delivery providers. The current application supports password sign-in and invitation tokens.
- Approve reporting currency, FX source, snapshot policy and any historical restatement.
- Initial worker hosting decision is daily Vercel Cron on the current plan. Confirm backup retention, audit retention and incident contacts before release.
- Agree latency and availability targets. The rehearsal uses a provisional 1-second query p95 target.
- Decide whether external CRM sync, attachments, private fields and expanded workflow actions belong in this release.
