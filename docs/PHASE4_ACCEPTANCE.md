# Product acceptance

The comparison uses public Apollo documentation. An authorized Apollo session and matching plan were not available for direct visual comparison. These results cover DealCRM's implemented sales workspace. Exact Apollo parity remains unverified.

| Scenario | Status | Evidence or difference |
| --- | --- | --- |
| Create and edit a deal | Verified locally | PostgreSQL HTTP tests cover validation, versions and conflicts. |
| Customize fields | Verified locally | Typed field creation and required-field protection are tested. |
| Filter and switch table or board | Verified locally | Scoped list and board counts tested. Saved views supported. |
| Change owner and close or reopen | Verified locally | Permission checks, stage intervals and closure actor tested. |
| Task and contact | Verified locally | Task lifecycle tested. Contact linking exists. Full assistive-technology review remains open. |
| Forecast and report | Verified locally | Worker and reporting tests check scoped totals and currency snapshots. |
| Export deals | Verified locally | Permission-scoped CSV supports selected standard and custom fields. |
| Enrichment and automation | Different | Public website metadata and bounded task or notification actions are supported. Apollo data coverage and external actions are unavailable. |
| CRM sync and file attachments | Deferred | No external CRM connection or file storage is configured. |
| Full Apollo visual acceptance | Unavailable | Requires authorized reference access and a product owner review. |

Reference documentation

- [Access and manage deals](https://knowledge.apollo.io/hc/en-us/articles/27945345029645-Access-and-Manage-Deals)
- [Set up deals](https://knowledge.apollo.io/hc/en-us/articles/40691781463437-Set-Up-Deals)
- [Export deals to CSV](https://knowledge.apollo.io/hc/en-us/articles/48217941127437-Export-Deals-to-a-CSV)
- [Report on deals](https://knowledge.apollo.io/hc/en-us/articles/27459823138573-Report-on-Deals)
- [Configure workflow triggers and actions](https://knowledge.apollo.io/hc/en-us/articles/50244418240909-Configure-Workflow-Triggers-and-Actions)

## Visual and accessibility checks

Run the production build, then run `npm run test:phase4:visual` with local PostgreSQL and Chrome or Edge. The isolated fixture captures screenshots at 320, 768, 1024 and 1440 pixels in `.phase4-artifacts`. The browser check also verifies dialog naming, initial focus, accessibility-tree presence, Escape and focus restoration. At 320 pixels the table scrolls horizontally. At larger widths the layout shows the navigation rail and table.

Review screenshots after changes. Perform a manual screen-reader pass with NVDA or VoiceOver, keyboard-only navigation across each screen, contrast checks, reduced-motion checks and mobile navigation before release sign-off. Automated accessibility-tree checks cannot establish screen-reader usability.

## Test commands

1. `npm test`
2. `npm run test:phase3`
3. `npm run lint`
4. `npm run typecheck`
5. `npm run build`
6. `npm run test:phase4:local`
7. `npm run test:phase4:rehearsal`
8. `npm run test:phase4:visual`
9. `npm audit --omit=dev`

The database commands refuse non-local connections and create disposable databases. A PostgreSQL account with database creation rights is required. The HTTP tests start local production servers on ports 3217 and 3227. Set `PHASE4_BROWSER` if the browser executable is outside the standard Windows paths.
