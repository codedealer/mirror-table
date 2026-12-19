# Firestore

[`firebase.json`](../firebase.json) points to the client access policy in [`firestore.rules`](../firestore.rules) and the index definitions in [`firestore.indexes.json`](../firestore.indexes.json) for the `(default)` database.

## Local verification

Run from the repository root after `pnpm install`. Use the [Firebase CLI](https://firebase.google.com/docs/cli) (`pnpm dlx firebase-tools`) and JDK 21 for the emulator. No production login is needed for this check:

```sh
pnpm dlx firebase-tools emulators:exec --only firestore --project demo-mirror-table 'node scripts/check-firestore.mjs'
```

The [smoke checks](../scripts/check-firestore.mjs) use a fresh local database and mock identities. They exercise table creation, owner edits, viewer queries and revocation, and widget linking. Add cases as policies change. The emulator does **not** enforce production composite index requirements.

## Refresh the index manifest

The initial export from `mirror-table` contained eight composite indexes and no single-field overrides. To compare the tracked manifest with a project's live configuration, use its project ID and an account allowed to list indexes. The export is read-only.

```sh
pnpm dlx firebase-tools login --no-localhost
pnpm dlx firebase-tools projects:list
pnpm dlx firebase-tools firestore:indexes --project SOURCE_PROJECT_ID > firestore.indexes.export.json
git diff --no-index firestore.indexes.json firestore.indexes.export.json
```

The temporary export is ignored by Git. Review differences in collection groups, query scopes, field order, directions, array modes and overrides. If the remote changes are intentional, replace `firestore.indexes.json` with the reviewed export and commit it.

## Manual deployment

Create a Firestore Native mode `(default)` database in the target Firebase project and configure Firebase Authentication for the app. Check the target project ID and review any console-only changes first: deploying rules replaces the remote ruleset. Run the emulator checks above, then deploy only the intended resource:

```sh
pnpm dlx firebase-tools deploy --only firestore:rules --project TARGET_PROJECT_ID
pnpm dlx firebase-tools deploy --only firestore:indexes --project TARGET_PROJECT_ID
```

Review any index deletion prompt; do not force deletion. Wait for indexes to finish building before testing table lookup, scene search and canvas queries in the new project. These commands do not copy documents, users, Drive files or credentials. To roll back rules, review the previous Git version and redeploy rules only.

## Authorization and query contracts

- **Private user data:** `users/{uid}` and its `tables`, `widgets`, `asset_properties` and `widgetLinks` collections have separate grants. Never add a recursive user grant: Firestore combines matching allows with OR. Table cards are display metadata, not authorization. Admin SDK operations bypass these rules and require server-side authorization.
- **Tables:** lookup uses `slug == …` and `viewers array-contains <uid>`. Viewers can read the entire table document, including the session map. Only the owner writes the table. An editor label alone grants no extra writes.
- **Ownership and cost:** the table, owner card, root category and first scene are created in one batch (`composables/useFirestoreTable.ts`). `getAfter()` checks the resulting parent on creation. Existing child owners are authoritative: preserve them across imports and never transfer a table without reconciling its descendants. Ordinary element, category and scene updates check ownership locally, avoiding parent reads on canvas edits.
- **Viewer access:** rules are not filters. A non-owner needs viewer membership and an enabled UID session assigned to a non-deleted scene. The element query must constrain `owner` to the table owner and `enabled` to `true` (`stores/scene-store.ts`). Keep live permission checks even though dependent reads can be billed. Scene and category listing is owner-only.
- **Table deletion:** `DELETE /api/tables/:id` checks the verified UID against the table owner in an Admin transaction. It replaces the table with a permanent `{ deletedBy, viewers: [] }` marker (no owner, slug or session), removes current viewers’ cards and marks the owner card for retry. This reserves the ID and prevents new child creation under existing rules. The server recursively deletes scenes (including elements) and categories, then removes the owner card. Only the original owner may retry this cleanup. Drive files and user widgets are independent and retained. No new query indexes are required.

## Widget links

Each `users/{uid}/widgetLinks/{linkId}` document binds one target to one Drive asset. The owner can query by `assetId` using default single-field indexing. Delete before relinking; dangling links remain readable and removable.

| Target | Document key | Fields |
| --- | --- | --- |
| `markdown`, `candela-player` | `widget:<widgetId>` | `kind`, `widgetId`, `assetId` |
| `nimble-actor` | `actor:<widgetId>:<actorId>` | `kind`, `widgetId`, `assetId`, `actorId` |

ID tokens are case-sensitive `[A-Za-z0-9_-]` strings of 1–256 characters. Creation checks the post-write widget's owner, ID, template and trash state. Nimble actors belong to `nimble-group` widgets; `stores/widget-link-store.ts` verifies membership in the actor array. Rules cannot verify Drive ownership, asset availability or the UI's Owner mode.
