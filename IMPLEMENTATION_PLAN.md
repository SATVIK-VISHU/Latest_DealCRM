# Deal Workspace implementation plan

## Scope and verification

This plan uses the four delivery phases requested for this project. It reorganizes the work in project description.md and Sales & Deal Management Architecture.pdf without authorizing the future core CRM or marketing expansion described there.

The existing application is a local JSON-backed prototype with a Next.js shell and a separate Node development server. The Prisma schema and SQL additions are reference artifacts. They are not connected to the running UI. Authentication, authorization and durable database writes must be built and verified before production use.

### Apollo comparison

The supplied https://app.apollo.io/#/deals link returned the public app shell. The authenticated workspace and its plan-specific settings were not available for hands-on verification. Public Apollo documentation and the supplied screenshots establish the following comparison.

| Area | Publicly documented Apollo behavior | Planned response |
|---|---|---|
| Access | Permission profiles control deal access, deletion scope, owner assignment and default currency | Provide configurable scoped permission profiles and role presets in phase 1 |
| Pipelines | Multiple pipelines, ordered stages with type, probability and forecast category | Implement configurable pipelines and safe stage transitions in phase 2 |
| Creation | Name, pipeline and stage required by default; additional required fields configurable | Match the form behavior where practical; project additionally requires company, owner and amount |
| Listing | Creation-date table, sorting, filters, editable columns, board, saved views | Build shared table and board filters, column preferences and saved views |
| Workspace | Profile with details, contacts, tasks, notes, activities and files | Build contextual deal workspace; files are a separate scope decision |
| Currency | Default currency and optional multiple currencies with converted company value; documented daily rate refresh | Preserve original values and reporting snapshots; implement provider and refresh policy in phase 3 |
| Custom fields | Typed fields, groups, ordering, required form fields | Implement typed global fields and groups; private fields need an explicit scope decision |
| Reporting | Pipeline, weighted forecast, win rate, stage volume, cycle, revenue trends, leaderboard and follow-up | Implement scoped reports and clearly defined metrics |
| Workflows | Deal-created/updated or scheduled triggers and manage-deal actions | Implement bounded internal rules; broader Apollo workflow builder requires separate scope |
| CRM sync | Salesforce and HubSpot affect pipeline ownership and editing | Excluded from current baseline; plan a separate integration contract if approved |

The target is near-complete functional parity for the Apollo Deals module, including permission configuration and everyday workflows. Track every documented capability in a parity matrix with verified, implemented, deferred and unverified states. Exact proprietary behavior, visual assets and internal algorithms cannot be verified or reproduced from public documentation. Aim for close functional and interaction parity with original branding. Record differences and review against an authorized Apollo workspace before claiming parity.

### Sources

- [Set Up Deals](https://knowledge.apollo.io/hc/en-us/articles/40691781463437-Set-Up-Deals)
- [Create and Assign Permission Profiles](https://knowledge.apollo.io/hc/en-us/articles/4409154208269-Create-and-Assign-Permission-Profiles)
- [Organize Users Into Teams](https://knowledge.apollo.io/hc/en-us/articles/5482714681869-Organize-Users-Into-Teams)
- [Create a Deal](https://knowledge.apollo.io/hc/en-us/articles/4415062486669-Create-a-Deal)
- [Access and Manage Deals](https://knowledge.apollo.io/hc/en-us/articles/27945345029645-Access-and-Manage-Deals)
- [Create a Custom Deal Field](https://knowledge.apollo.io/hc/en-us/articles/41033810169357-Create-a-Custom-Deal-Field)
- [Import a CSV of Deals](https://knowledge.apollo.io/hc/en-us/articles/26783954015245-Import-a-CSV-of-Deals)
- [Export Deals to a CSV](https://knowledge.apollo.io/hc/en-us/articles/48217941127437-Export-Deals-to-a-CSV)
- [Report on Deals](https://knowledge.apollo.io/hc/en-us/articles/27459823138573-Report-on-Deals)
- [Manage and Troubleshoot Workflows](https://knowledge.apollo.io/hc/en-us/articles/50244875783309-Manage-and-Troubleshoot-Workflows)

## Phase 1 — Identity, database and authorization

### 1.1 Establish the data foundation
1. Inventory the JSON prototype and schema in the PDF. Produce a schema diff before changing tables. Preserve existing records through a reviewed import; never reset an existing database.
2. Use PostgreSQL and pinned Prisma v6. Generate a complete baseline migration on a disposable database, then apply reviewed SQL constraints and indexes. The existing SQL appendix contains additions only.
3. Implement organizations, users, memberships, teams, team memberships, permission profiles, pipeline access, sessions, audit records, idempotency records and outbox foundations. Seed currencies and a default pipeline template.
4. Use UUIDs, UTC timestamps, date-only expected close values, Decimal(19,4) money and Decimal(19,8) exchange rates. Add composite tenant foreign keys, partial unique indexes and restrictive deletion rules.
5. Introduce server-only repositories and domain services. Remove JSON writes from deployed routes after verified migration. Use pooled connections for web and direct connections for migrations.

### 1.2 Authentication
- Sign-in, sign-out, session expiration, workspace selection and session revocation.
- Choose a maintained identity provider or reviewed password implementation. For passwords use a modern password hash, verified email, rate limiting and single-use expiring recovery tokens. Never store plaintext credentials.
- Store opaque session tokens as hashes server-side. Set Secure, HttpOnly, SameSite cookies in production. Validate CSRF and origin on mutations.
- Invite users through expiring single-use invitations. Enforce active membership on every request and workspace switch. Clear client caches and subscriptions on switch.
- Test expired sessions, revoked memberships, forged organization IDs, session fixation and cross-site mutation attempts.

### 1.3 Roles and permissions

Apollo documents Admin, Non-admin, Billing and seat manager, and Call assistant profiles. It also offers configurable permissions and team scopes. Our initial product roles are Admin, Sales Manager, Account Executive and Viewer. These are project presets, not Apollo's exact role names.

| Capability | Admin | Manager | Executive | Viewer |
|---|---|---|---|---|
| View deals | Organization | Authorized teams/pipelines | Own and permitted team views | Allowed pipelines/teams |
| Create and edit | Organization | Managed scope | Own deals | No |
| Transition | Organization | Managed scope | Own open deals | No |
| Reopen closed | Yes | Managed scope | No | No |
| Archive | Yes | Managed scope | No | No |
| Assign owner | Active org member | Managed team | Self by default | No |
| Change default currency | Yes | No | No | No |
| Manage members and profiles | Yes | No | No | No |
| Configure pipelines and fields | Yes | Read | Read | Read if needed |
| Draft workflow | Yes | Yes | No | No |
| Publish or replay workflow | Yes | No | No | No |
| Reports | Org | Managed scope | Authorized scope | Read scope |

- Implement capability checks plus OWN, TEAM, ORG scopes. Team membership alone grants no permission. Track view, edit, assign, archive/delete, currency, configuration, export and workflow activation separately.
- Admin bypasses team restrictions only within the active organization. Enforce last-admin protection and prevent assigning inactive owners.
- Return 404 for inaccessible records and 403 for forbidden actions on visible records. Apply identical scope to counts, search, reports, events and child records.
- Admin settings show members, teams, permission profiles and invitations. Invalidate policy caches immediately on changes.

### 1.4 Configurable permission profiles — Apollo-aligned

Implement editable permission profiles as a first-class Phase 1 feature. Seed Admin, Sales Manager, Account Executive and Viewer as system presets. Allow admins to clone presets into custom profiles, edit custom capabilities and scopes, assign profiles to members, and inspect effective access. Protect the last active admin and prevent privilege escalation.

| Capability | Scope or behavior |
|---|---|
| View deals | NONE / OWN / TEAM / ORG |
| Create and edit deals | Separate capabilities with permitted ownership scope |
| Delete/archive deals | NONE / OWN / TEAM / ORG; retain history |
| Assign deal owners | NONE / SELF / TEAM / ORG, active members only |
| Change default currency | Separate organization setting permission |
| Manage pipelines and stages | Configure, reorder and archive permissions |
| Manage users and teams | Invite, deactivate, assign teams and profiles |
| View analytics | Scoped reports, totals and drill-down |
| Export deals | Separate permission with identical record scope |
| Manage custom fields | Configure definitions and required fields |
| View workflows | Scoped read |
| Draft workflows | Create and edit drafts |
| Activate workflows | Publish, disable and enable |
| Replay executions | Separate admin permission |

Store profile definitions and assignments per organization. Evaluate capabilities server-side using active membership and team relationships. Define deny-by-default behavior and one effective profile per membership. Prevent editing protected system presets into unsafe configurations. Apply profile changes immediately to subsequent requests and invalidate cached permissions.

Provide Settings > Team & permissions > Permission profiles with a profile list, capability matrix, scope selectors, member assignments, save validation and audit history. Hide unavailable actions in the UI while enforcing the same rules in every API and service.

Acceptance tests cover custom profile creation and assignment, scoped queries and mutations, owner reassignment boundaries, currency changes, activation restrictions, last-admin protection, revoked permissions and cross-tenant access. Phase 2 and 3 must enforce their corresponding capabilities when those features ship.

### Exit gate
Real PostgreSQL integration tests prove isolation, role restrictions, last-admin protection, session lifecycle and rollback. Build, type checks and tests pass. Deploy a protected staging environment with no production secrets in source.

## Phase 2 — Pipelines, deals and workspace

### 2.1 Pipeline administration
- Multiple named pipelines, default selection, team visibility and archive state. Preserve at least one active default.
- Stage name, order, OPEN/WON/LOST type, probability, forecast category and optional stale threshold. Validate terminal rules, unique names and probability bounds.
- Reorder atomically using expected version. Disallow removal of referenced stages; provide explicit migration of active deals. Retain historical stage identities.
- Admin editor with keyboard reorder, impact preview and conflict handling.

### 2.2 Deal model and ownership
- Name, company, pipeline, stage, status, owner membership, optional team, description, next step and next step date.
- Original amount and ISO currency, reporting currency, FX rate, rate timestamp, converted and weighted amounts. Preserve decimal strings at API boundaries. Block unsupported pairs until a valid rate exists.
- Expected close date, baseline/revised date and actual close timestamp. Record loss reason and closure actor. Owner reassignment requires capability and active permitted target.
- Custom typed values, created/updated actor and timestamps, soft archive, integer version.
- Name-only company Quick Add retains the unfinished deal draft. Normalize domains and deduplicate within tenant using unique constraints and race-safe lookup. No network call during create.

### 2.3 Lifecycle and consistency
- Create deal and initial stage history, audit and outbox in one transaction.
- Update only supplied fields with expectedVersion. Return 409 with current version on conflict; preserve draft and offer reload/compare.
- Stage transitions validate pipeline membership and terminal state. Close-won/lost require applicable fields; reopen restricted to manager/admin. Close previous history interval and open exactly one new interval atomically.
- Define financial correction permissions for closed deals. Reassignment and pipeline migration are auditable. Use idempotency keys for create and transition retries.
- Version means optimistic concurrency and audit history. Full document snapshots and arbitrary rollback are deferred.

### 2.4 List, board and imports
- Table default sorted by creation date with stable UUID tie-breaker and cursor pagination. Columns for name, company, amount, currency, stage, owner, dates, forecast and health when available.
- Search and filters for pipeline, stage, owner, team, amount, created and close dates. Serialize validated filters and view in URL. Saved views and column order/visibility; distinguish personal and shared permissions.
- Board shares filters and totals, pages per stage, supports drag and keyboard move. Roll back optimistic moves on failure. Show stage counts and value across all matching records.
- Page-local selection with authorized bulk reassignment/archive and per-item errors. CSV import maps columns, validates preview, resolves owners and stages, reports row errors and avoids duplicate retry. CSV export respects scope and permission; escape spreadsheet formulas.

### 2.5 Deal workspace
- Route-loaded properties rail, activity timeline and execution panel. Overview and All Fields, contextual actions, stage history and owner/date editing.
- Company profile with domain, provenance and enrichment status. Contextual contacts with name, title, email and phone, same-company association, buyer role and one primary contact. Unlink without deleting contact.
- Activities include notes, calls, meetings and manually logged email. Actor, occurred time and body, paginated filters. No outgoing email integration assumed.
- Tasks include title, description, assignee, due date, priority and status. Complete, reopen or cancel with version checks. Show upcoming tasks and global scoped task list.
- Custom field definitions with immutable key/type, labels, groups, options, required flag and ordering. Validate typed values and backfill before making existing fields required. Deactivation preserves history.
- Independent loading/error states, keyboard dialogs and mobile stacked sections. Preserve drafts on failure.

### Exit gate
Create, edit, reassign, transition, close, reopen, archive and Quick Add pass against PostgreSQL. Test concurrent edits, duplicate domains, permissions, history intervals, import failures, currency precision and board/list agreement.

## Phase 3 — Enrichment, risk, reporting and automation

### 3.1 Durable jobs and enrichment
- Transactional outbox with leased claims using SKIP LOCKED, bounded concurrency, lease tokens, retries with jitter and dead-letter state. Replays retain idempotency keys.
- Separate worker runtime. Website enrichment only after commit. Restrict schemes, ports and destination addresses; resolve and revalidate redirects, block private/link-local networks and enforce response size/time limits and egress controls.
- Extract public website metadata with source URL, observed date and confidence. Preserve manual edits, use generation fences, TTL and explicit partial/failed/not-available states. Browser fallback only in isolated sandbox with bounded resources.
- UI exposes status, history and authorized retry. Test DNS rebinding, redirects, blocked domains, worker crash and duplicate delivery.

### 3.2 Health and notifications
- Deterministic documented deductions for stalled stage, missing next step, overdue close and single-threaded committee. Clamp score 0–100; display reasons and last computed time.
- Recompute on changes and scheduled clock events. Closed deals resolve alerts. Preserve resolved history, deduplicate open alerts and recheck access.
- Scoped in-app notifications, unread count, mark read and linked deal navigation. SSE invalidation with polling fallback and reconnect deduplication.

### 3.3 Currency and forecasting
- Select reporting currency and enabled deal currencies. Default new deal currency independently from original deal amounts. Use verified rate provider, scheduled refresh, freshness and failure monitoring.
- Define snapshot policy and rounding explicitly. Preserve original amounts and rate provenance. Never sum mixed currencies. Missing rates show unavailable; do not silently assume 1.
- Weighted value equals reporting amount times probability divided by 100. Forecast by period, pipeline, owner and team, with mutually exclusive categories, booked won and unscheduled counts.
- Quotas with explicit currency and date periods. Compare like-for-like totals and drill into the same filtered deals.

### 3.4 Analytics
- Deals analytics with count, won revenue, win rate, average size, weighted forecast, stage volume, cycle and stage dwell, revenue trends, owner leaderboard and follow-up list.
- Define cohort, time zone and period for every metric. Win rate is won divided by won plus lost. Null denominator displays N/A. Use history for stage duration and distinguish re-entry.
- Show accessible charts and table equivalents. Verify aggregations using fixed fixtures and scoped queries.

### 3.5 Bounded workflows
- Draft, validate, preview and publish rules. Triggers for deal created, stage changed, closed won/lost, stalled, approaching close and missing next step.
- Allowlisted typed conditions and ordered actions for create task and notify. Limit conditions/actions; no arbitrary scripts or outbound messages.
- Snapshot rule version at dispatch, unique execution per rule/event, idempotent action keys, transactional outputs, retry and audit logs. Admin activates/replays; manager drafts within scope.
- Test crash recovery, repeated scheduled events, disabled rules, reassignment and revoked permissions.

### Exit gate
Worker replay produces no duplicate tasks. Risk resolves correctly over time. Forecast totals reconcile with detail and FX snapshots. Cross-tenant events and report leakage tests pass.

## Phase 4 — Hardening, visual acceptance and deployment

### 4.1 Security and reliability
- Threat model authentication, tenancy, permissions, data exports, enrichment and worker credentials.
- Review dependency vulnerabilities, secret handling, CSP, secure headers, rate limits, input validation, audit retention and log redaction.
- Exercise backup/restore and forward migration on a disposable database. Test rollback of application deployment against expanded schema.
- Load test scoped lists, board counts, search and reports with representative tenant sizes. Establish measured latency targets and inspect query plans.

### 4.2 Product and accessibility QA
- Compare authorized Apollo sessions against a scenario checklist: create, customize fields, filter, switch views, edit, change owner, close, reopen, task, contact and report.
- Record each scenario as verified, different, deferred or unavailable. Review screenshots at 320, 768, 1024 and 1440px.
- Keyboard-only and screen-reader testing, focus restoration, contrast, reduced motion, form errors, empty/loading states and mobile navigation.
- Run unit, PostgreSQL integration, concurrency, authorization and end-to-end suites. Run lint, TypeScript and production build.

### 4.3 Deployment
- Configure Vercel Next.js web deployment, managed PostgreSQL, pooled runtime URL and separate direct migration URL. Configure secrets server-side and preview-specific databases.
- Run reviewed migrations before compatible application release. Deploy durable worker and scheduler on a suitable long-running or managed job platform; Vercel web functions alone do not run a permanent worker.
- Configure health checks, error monitoring, queue lag/dead-letter alerts, backup policy, incident response and rollback runbook.
- Smoke test sign-in, scoped deal creation, stage move, reporting and background job in staging. Promote only after sign-off.

### Exit gate
All acceptance scenarios pass, restore rehearsal succeeds, deployment is observable and rollback is documented. No public release of the JSON prototype with real customer data.

## Delivery sequence

Deliver vertical slices with migrations, service tests, API contracts and UI together. Phase 2 depends on phase 1 authorization and persistence. Phase 3 depends on durable events and stable deal history. Security tests run throughout; phase 4 is the final release gate. Estimate dates after reviewing staffing, hosting and identity/FX provider choices.

## Decisions to record

- Identity provider and invitation delivery.
- Whether Apollo-compatible private fields, file attachments, saved-view sharing and CRM sync are included in this release.
- Reporting currency changes after first deal, FX provider, rate timestamp and historical restatement policy.
- Hosting for worker, retention windows and agreed performance targets.
