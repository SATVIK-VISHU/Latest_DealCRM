# Phase 1 schema review

The PDF schema is the baseline for a new PostgreSQL database. No existing database has been reset or migrated.

| Prototype | PostgreSQL mapping |
|---|---|
| settings.organization | Organization.name, slug, reportingCurrency |
| No identity | User, Session, OrganizationMember |
| settings.teams | Team and TeamMember |
| Fixed roles | PermissionProfile plus membership assignment; RolePermission retained for compatibility |
| stages array | Pipeline and ordered PipelineStage |
| deal.company string | Company linked by tenant key |
| deal.owner display name | OrganizationMember user ID, requires explicit mapping |
| deal.amount number | Decimal amount, reporting amount and FX snapshot |
| deal.history | DealStageHistory and AuditLog |
| contacts/tasks/activities | Tenant-linked child tables |
| JSON file | No automatic production writes or import |

New identity tables include PermissionProfile, Invitation and AuthThrottle. Memberships gain a profile reference. The baseline includes composite tenant foreign keys and the reviewed SQL appendix indexes and checks.

For an existing deployment, compare its actual schema first. Use a forward migration and a backup. The baseline is only for a new database. Keep the JSON source read-only until a reviewed import maps owners, currencies, stage identities and children. Do not infer identity from display names. Reconcile counts and amounts before switching traffic. No automatic import has been run.
