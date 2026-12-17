# Sales & Deal Management — Design System
**Version 1.0 | 17 December 2026 | Design baseline | Phases 1–2**

Companion documents: project description.md and Sales & Deal Management Architecture.pdf. This is an original visual system: use Apollo as a functional reference, Apple for restraint and motion, Linear for interaction economy, Stripe for data hierarchy. Do not recreate their branding, proprietary screens or artwork. Screen labels and schemas in this set are normative; examples are fictional.

## 1. Visual language and design tokens

Use React, Tailwind CSS, accessible headless primitives, Lucide icons and Recharts. Use CSS variables for semantic tokens; do not hardcode colors in feature components. Default light theme; optional dark theme ships only after contrast testing. Inter (local font), system sans fallback; tabular-nums for financial values, dates and counts.

| Token | Light | Dark (optional) |
|---|---|---|
| canvas | #F5F7FA | #10141D |
| surface | #FFFFFF | #181F2B |
| elevated | #FFFFFF | #212A38 |
| border | #DDE3EA | #364255 |
| text | #172739 | #E9EEF5 |
| muted | #53677C | #AAB8C8 |
| primary | #205C85 | #8FC9F5 |
| selected | #E8F1FA | #233F57 |
| success | #17643D | #7EE3B0 |
| warning | #80520A | #FFD080 |
| danger | #A42A35 | #FFADB4 |
| focus | #176DA8 | #9DDAFF |

Use 4px spacing baseline: 4, 8, 12, 16, 20, 24, 32, 40, 48. Borders 1px; radii 6px inputs, 8px panels, 12px dialogs, pill only for semantic status. Shadows: none for static cards; floating menus 0 4px 16px rgba(23,39,57,.10); dialogs 0 16px 48px rgba(23,39,57,.18). Reserve accent for CTA/selection, not all chart series. No gradients, decorative badges, giant hero cards, or ornamental numerals.

| Type | Font / line | Weight | Use |
|---|---|---|---|
| page | 24/32px | 650 | page title |
| section | 18/26 | 600 | sections |
| card title | 14/20 | 600 | title, labels |
| body | 14/20 | 400 | standard content |
| dense | 13/18 | 400 | table cells |
| metadata | 12/16 | 500 | supporting details |
| metric | 26/32 | 650 | KPI values |

Icons 16px in tables, 18px buttons, 20px nav; always label ambiguous actions, tooltip on icon-only buttons, aria-label. 36px standard control height, 32px compact desktop, 44px touch. Focus ring 2px + 2px offset. States use text/icons as well as color. WCAG AA target (4.5:1 normal text; 3:1 large text and non-text controls), no reliance on hue; verify actual combinations.

## 2. Layout and navigation

Desktop >=1280: 232px persistent sidebar, 56px top bar; main scroll region padded 24px (32px wide screens), 12-column grid with 16px gutters. 1024–1279: 200px sidebar, 16px main padding. 768–1023: 64px rail, labeled on expand. Below 768: hamburger sheet, top bar 52px, 12px padding, one column. Maintain visible keyboard access, no horizontal page overflow except intentionally scrollable board/table. Table on phone shows name, value, stage and tap to full detail; Kanban uses stage selector plus vertically stacked cards; no forced drag gesture; charts and drawers full width.

Sidebar: workspace switcher; Overview, Deals, Forecast, Analytics, Tasks, Automation; Settings group (Pipelines, Custom fields, Team & permissions, Organization). Company/contact access is contextual through deal forms and workspace, not a prospecting module. Show only permitted items. Topbar: breadcrumbs (Overview or Deals / pipeline / deal), global search, notifications, profile. Use /deals?pipelineId=&view=board|table&ownerId=&stageId=&q=&status=&sort=&closeFrom=&closeTo= with omitted defaults. Validate query values; browser back preserves filters. Global search groups accessible deals, companies, contacts; results keyboard navigable, server scoped, debounce 250ms, 8 per group; no global data leakage. Cmd/Ctrl+K command palette: navigate, create deal/task, switch workspace, search; disabled actions not listed.

Workspace switch validates membership; clear all cached data, SSE stream and current selection; reset tenant-specific filters; never carry IDs across. Profile menu: name, workspace, sign out, theme if supported. Notification popover: unread count (cap 99+), time, readable message, mark read, link to authorized deal; inaccessible link shows neutral unavailable state.

Shell routes: /overview, /deals, /deals/[dealId], /forecast, /analytics, /tasks, /automation, /settings/pipelines, /settings/custom-fields, /settings/team, /settings/organization. All pages use the same toolbar, content title, primary action placement top right. Drawers are route-aware only for full deal navigation; contextual metadata drawer uses local state. No duplicate page titles or introductory filler.

## 3. Screen specifications

Common state pattern for ALL screens below: initial load uses geometry-matched skeleton (no fake data); empty with one relevant permitted CTA, filtered empty with Clear filters, error inline retry retaining input, mutations disable submit and show local progress; success updates canonical server data (toast only for discrete actions), failed write never claims completion. 401 routes to sign-in, 403 shows no sensitive details, 404 neutral unavailable, 409 offers reload and compare drafts. All forms label inputs, identify required fields, show error under input and focus first invalid field; preserve values on error. Use dialog aria-modal, trap focus, return focus, Escape; warn about unsaved edits. Dialog sizes 440/600; drawer 480–640px (mobile full width). Avoid nested modals: Quick Add occupies a subview in the create-deal drawer and returns with form intact.

### 3.1 Sales overview
Header title Overview + date/pipeline/team filters, Create deal action. KPI strip: open pipeline, weighted pipeline, closed revenue, win rate (with explicit window), stalled deals. Under it two-column pipeline composition bar (stage counts, totals) and forecast category breakdown, then deals needing attention sorted severity/due date and today's tasks. Select stage/alert => Deals with matching filters; owner filter respects scope. Single currency label at strip level; null metrics show em dash plus reason. Empty pipeline CTA to create first deal or configure pipeline depending role. Chart loading skeleton preserves height; error in separate widget not entire page. Mobile KPI 2 columns, chart stacked; detail opens deal workspace.

### 3.2 Pipeline management
Settings/Pipelines: list with name, stages, visibility/team restriction, active deal count, default/archive status. Admin creates pipeline using editable default template; manager read-only. Row click opens configuration page: metadata, access teams, stages ordered in grid (drag handle, name, stage type, probability %, forecast category, threshold days, active). Stage type controls terminal probability/category; default pipeline radio, archive confirmation with consequences. Block removing stages referenced by deals/history; offer bulk reassignment before deactivation. Reorder sends full order and version; conflict reloads. Inline validation unique names and at least one active OPEN/WON/LOST. Empty onboarding CTA; mobile reorder buttons.

### 3.3 Kanban board
Primary toolbar pipeline selector, board/table segmented toggle, search/filter, Create deal. KPI strip responds to same filter scope; horizontally scrolling 280px columns, 12px gap, sticky stage headers: stage name, count, converted sum and weighted sum. Card 12px padding: deal name, company, original amount/currency; converted amount detail if different, owner initials, effective close date, alert count, next step status. Order by close date ascending/null last, then id; no manual rank persistence. Click opens deal; context menu edit, move, open, archive if allowed. Drag across stage droppable region; keyboard move menu equivalent. Confirm lost reason or reopen before final mutation. Ghost placeholder, live accessible announcements, rollback + conflict message. Empty column has drop target and create permitted in open stage. Stage paging via Load more with total count in header; never assume loaded cards are all deals. Mobile stage selector as above.

### 3.4 Deal table
Sticky header; default columns Deal, Company, Owner, Stage, Amount (original), Reporting amount, Close date, Forecast, Health, Updated. 44px standard/36 compact rows; fixed left deal name, right action; financial cells right aligned. Server cursor pagination 50 rows, stable id tie-breaker. Column chooser and density local preference; filters chip row with AND across fields; custom fields appear only if enabled. Checkbox selection page-local, explicit bulk action applies to IDs not entire dataset; confirm archive/reassign, show per-item failures and retain failed selection. Inline close date/owner changes use latest version; stage via same transition dialog. Filter/no-results distinct. Mobile condensed list with details drawer, no hidden destructive action.

### 3.5 Create/edit deal
Drawer with sections: name/company, pipeline/stage, owner/team, amount+ISO currency, expected close date, next step, optional description and active custom fields. Required name, linked company, open stage, owner, amount; date recommended but nullable. Dropdown defaults pipeline, first open stage, current user; team optional and membership constrained. Amount is decimal text not JS float, show reporting equivalent with timestamp and stale indicator. On change pipeline require remap stage. CompanySearch offers existing candidates, Create & enrich or Quick Add; selected company chip exposes enrichment status; PENDING never blocks save. Edit drawer uses version and changes only supplied fields; closed amount/currency edit restricted to manager/admin correction with reason. Save returns canonical deal and focus card; cancel warns unsaved. Mobile full-screen drawer with sticky actions.

### 3.6 Deal 360 workspace
Breadcrumb then heading + owner, stage status, health, actions; stage progress segmented path (not percent progress) shows current stage, past visited stages from history. Desktop grid 280px properties / flexible center / 300px execution rail; tablet left+center with execution tab; mobile tabs Overview, Activity, Tasks, Contacts. Properties: company link, original and reporting amounts, rate/as-of, forecast category/probability, baseline/revised close date and actual close when present, custom fields. Center: next step composer, activity timeline with filter and cursor; audit-compatible system events, notes/calls/meetings/manual email logs. Rail: buying committee, tasks, open alerts with reasons and remediation CTA. Each section independently loads/retries. Inline editing commits on Save/Enter not blur; no stale field overwrite. Stage action drives transition/reopen dialogs.

### 3.7 Company profile and metadata drawer
Header company name, domain link (sanitized external URL), status, last updated/confidence. Sections typed industry, HQ, employee estimate, founding year, description, tech signals, public social links, source URLs/observed dates. Null => Not available, not 0. Distinguish manual vs scraped evidence and stale status; manual values protected. PENDING/RUNNING progress text, PARTIAL shows missing fields, FAILED error summary and retry button, NOT_AVAILABLE explains missing/blocked domain; no retry without valid domain. Actions Edit metadata, Retry enrichment, View history (jobs, attempts, timestamps, extractor, terminal result). SSE updates summary and history without stealing focus; stale pending refresh available. No third-party logo hotlinks; use initials unless safe approved cached image. Company search debounce + normalized domain exact first, name fuzzy candidates with no auto-merge.

### 3.8 Contacts and buying committee
Workspace contacts section with name/title/email (permission scoped), role chip and Primary marker. Add existing company contact or create inline name, email/title/phone optional; role select CHAMPION/DECISION_MAKER/INFLUENCER/BLOCKER/END_USER. Only one primary; selecting new primary removes prior in one mutation; duplicate association prevented. Remove association not contact record; company mismatch blocked. Empty CTA Add contact. Warn single-threaded without blaming sales rep. Mobile stacked items.

### 3.9 Revenue forecasting
Header period/pipeline/team/owner, reporting currency + FX freshness. KPI: gross open, weighted, expected closed-in-period, commit, best-case, booked won. Stacked category bars by month (nonoverlap categories; closed separate); table owner/category totals and quota attainment if configured. Show expected period excludes unscheduled; drill into filtered deals. Tooltip exposes calculation, source window, as of. No unavailable quota displayed as zero. Date filter change retains data as updating with muted overlay; accessible tabular equivalent. Mobile charts stack; horizontal table scroll.

### 3.10 Sales analytics
Filter bar consistent with Forecast. Cards win rate, average won size, cycle days, velocity, stage conversion. Funnel based on distinct cohort deals, disclose skip/re-entry; trend closed revenue by period and stage dwell; breakdown by owner and close-date slippage. Filtered datasets, null denominators show N/A; charts use labeled axes and patterns/symbols not hue alone; table alternate. Drill using exact metric definition and period. No report builder or AI claims. On mobile single chart per row.

### 3.11 Tasks and activities
Tasks list grouped Overdue, Today, Upcoming, Completed; filter owner/status/due, row title linked deal, due, assignee, status. Add/edit task drawer, Complete, Reopen, Cancel (confirm); status update optimistic with rollback. Activity composer in workspace type/subject/body/occurred time, explicit submit, no automated email sending. Timeline reverse chronological; event actor and timestamp, expandable detail, system-event icon. Empty no activity CTA, on mobile compact cards. Only permissions allowed by linked deal.

### 3.12 Deal health and risk
Badge score 0–100 + textual Healthy (80–100), Attention (50–79), At risk (0–49); tooltip lists four deterministic deductions and last calculation. Alert list displays type, severity, resolved/open, age, remediation (add contact, set next step/date, move stage). Resolved alerts remain history; no arbitrary dismiss in initial release. Dashboard click opens filtered accessible deals. If risk recomputation delayed show last known status and updating; closed deals not flagged. Mobile alert cards.

### 3.13 Workflow automation
Manager/Admin only write (Admin publishes initial release); list trigger, enabled, last run/status. Create/edit rule drawer with WHEN trigger, IF condition builder (AND, allowlisted fields/operators), THEN ordered actions (create task, in-app notify). Preview sample accessible deal, show validation, enable/disable confirmation; no code execution, unrestricted DAG or external send. Rule edit increments version; execution log detail shows pinned config and steps/errors, retry failed permitted actions with same idempotency key; status PENDING/RUNNING/RETRYING/COMPLETED/FAILED/SKIPPED. Mobile stacked form; no canvas dependency.

### 3.14 Team and permissions
Admin settings list members name/email role/team/status; invite/add by verified identity, assign roles and team, deactivate with warning for owned deals, prevent last admin removal. RolePermission grid grouped by capability and OWN/TEAM/ORG; fixed seeded role templates, admin can review, custom roles deferred. Manager sees own teams/rep totals but cannot grant access. Restricted pipeline access explicitly shown; hidden actions plus enforced backend. Changes invalidate sessions/permissions immediately. Confirmation dialog for deactivation; mobile list and detail sheet.

### 3.15 Custom fields
Admin table key/label/type/required/options/order/active; create typed field, preview deal form, validate stable unique key/options. Required change only after migration/backfill or existing deal edit warning; field type immutable once values exist; deactivate retains values, no silent deletion. Filter builder type-specific operators; date and decimal use native types. Empty CTA Add field. Pipeline configuration as 3.2. Organization settings: name/timezone/reporting currency; reporting currency locked after first deal until explicit migration strategy in later phase.

## 4. Interaction and component contracts

Motion: state 100–150ms ease-out, menu 120ms, drawer 200ms cubic-bezier(.2,.8,.2,1), dialog 180ms, board reorder 160ms; no animation on large table redraws; reduced-motion turns transitions off except non-motion loading feedback. Toast 4s noncritical, errors persist until dismissed; announcements polite except blocking errors. Skeleton no shimmer if reduced-motion. No automatic scroll jump after background updates. Keyboard focus order chronological, skip to content, Escape closes top layer only. DnD event uses {dealId,targetStageId,expectedVersion}; optimistically patch only visible lists, rollback snapshot upon failure; wait for server response before success; invalidate totals and risk query; concurrent stale request 409.

| Component | Required interface/variants and behavior |
|---|---|
| DataTable | columns, rows, cursor, loading/error, onSort, selection; sticky header, keyboard, empty variants; no data fetch inside |
| KanbanBoard | stages, cardsByStage, totals, onMove, onLoadMore; accessible move control; pending placeholder |
| PipelineSelector | accessible pipeline options, value, onChange; archived read-only options where history requested |
| DealCard | id/name/company/amount/currency/owner/date/health; compact/standard; no business mutation inside |
| DealDrawer | create/edit mode, draft, version, submit, close; nested company subview |
| DealWorkspace | route-loaded detail with independent timeline/tasks/alerts query boundaries |
| CompanySearch | debounced input, exact/fuzzy results, choose/create, explicit no match |
| CompanyMetadataDrawer | fields, provenance, status, history, retry/edit; same component from list and detail |
| ContactSelector | companyId, linked ids, search/add, selected role; dedupe |
| ActivityTimeline | ordered events, cursor, filter; SYSTEM_EVENT read-only |
| ForecastChart | series, reportingCurrency, period, access-scoped data; chart/table alternatives, missing data |
| HealthIndicator / AlertBadge | score or type/status/severity + label; tooltip reasons; no color-only encoding |
| FilterBuilder | field schema and operators, URL serialization, reset; validate unknown field |
| BulkActionToolbar | checked IDs, permitted actions, result per item, clear; never silently select unseen rows |
| WorkflowBuilder | trigger, validated conditions/actions, preview, version, save/activate; action reorder |
| CurrencyAmount | decimal string + ISO code; locale display, FX tooltip; no arithmetic in client |
| FormField / Dialog / Drawer | accessible label, description/error, async disabled state, focus management |
| NotificationMenu | unread items, read action, permission-checked navigation, SSE invalidation |

State: URL owns list filters and selected view; Server Components query initial authorized DTOs; TanStack Query owns subsequent list/detail/summary fetches; local state owns drafts, open drawers, drag previews. Cache keys include organization and permissions context. Revalidation after mutation targets deal, board/list, summary, timeline and affected company; SSE events invalidate scoped results, do not overwrite unsaved inputs. Handle disconnect with backoff and polling while visible. Never store sensitive tenant data in localStorage.

## 5. Delivery checklist
- [ ] Implement tokens, shell, focus, control states before features.
- [ ] All 15 screens have permission-filtered actions and loading/empty/error/success cases.
- [ ] 320, 768, 1024 and 1440px layouts tested; keyboard-only create, move, close, filter, retry.
- [ ] Contrast checks, reduced motion, screen-reader tests and non-color status labels.
- [ ] Test concurrency conflict, Quick Add context preservation, stale FX, enrichment reconnect, multi-tenant switch.
- [ ] Compare screenshot review against this original design language rather than copying another product.
