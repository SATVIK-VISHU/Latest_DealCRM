# Deal version history

Every deal creation, field edit, stage transition, archive, custom field edit, contact link change, reporting-currency revaluation and restore records a full deal snapshot in the same database transaction. Snapshots include deal properties, custom field values and linked contact roles. Activities and tasks remain independent records and are not rolled back.

Open a deal and select Deal version history to browse versions, inspect differences and restore a selected version. Restoring creates a new version and retains all earlier versions. The server checks current deal visibility, edit permissions, ownership, stage transition, archive and closed-financial permissions as applicable. Concurrent edits return a conflict. Unavailable historical references or required fields prevent restoration.

The migration records one baseline for each existing deal. Earlier full snapshots cannot be reconstructed from stage history. Existing stage history remains available separately. Restoring a different reporting currency uses an available rate in the current reporting currency. Review the resulting financial values before further edits.

Run npm run db:generate and npm run db:deploy against the intended database. The local migration was applied during implementation. Hosted migration and deployment require a separate rollout.
