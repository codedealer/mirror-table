# Firestore

[`firestore.rules`](../firestore.rules) is the source of truth for client access to the `(default)` database. [`firebase.json`](../firebase.json) currently configures **rules only**. The production composite indexes still need to be exported before a fresh project can reproduce all queries.

## Local verification

Run from the repository root after `pnpm install`. Use the [Firebase CLI](https://firebase.google.com/docs/cli) (`npm install -g firebase-tools`) and JDK 21 for the emulator. No production login is needed for this check:

```sh
firebase emulators:exec --only firestore --project demo-mirror-table 'node scripts/check-firestore.mjs'
```

The [smoke checks](../scripts/check-firestore.mjs) use a fresh local database and mock identities. They exercise table creation, owner edits, viewer queries and revocation, and widget linking. Add cases as policies change. The emulator does **not** enforce production composite index requirements.

## Capture the production indexes (one-time setup)

The reported baseline is **eight composite indexes** and **no single-field exemptions**. Do not substitute an empty index file. With an account allowed to list indexes, run the following read-only export. Use the Firebase project **ID**, not its display name or app ID.

```sh
firebase login
firebase projects:list
firebase firestore:indexes --project SOURCE_PROJECT_ID > firestore.indexes.export.json
node -e 'const x = require("./firestore.indexes.export.json"); console.log(x.indexes.length, "composites", x.fieldOverrides?.length ?? 0, "field overrides")'
```

Compare the export with **Firestore Database → Indexes** in the source project. Check collection groups, query scopes, field order, directions and array modes. Investigate discrepancies before proceeding. The temporary export is ignored by Git.

1. Rename the reviewed export to `firestore.indexes.json` in the repository root.
2. Add `"indexes": "firestore.indexes.json"` beside `"rules"` inside `firebase.json`'s `firestore` object.
3. Commit both files together and update this document to mark the baseline captured. For later exports, review the diff before replacing the tracked file.

## Manual deployment

Create a Firestore Native mode `(default)` database in the target Firebase project and configure Firebase Authentication for the app. Check the target project ID and review any console-only changes first: deploying rules replaces the remote ruleset. Run the emulator checks above, then deploy only the intended resource:

```sh
firebase deploy --only firestore:rules --project TARGET_PROJECT_ID
# Only after the index manifest is captured and configured:
firebase deploy --only firestore:indexes --project TARGET_PROJECT_ID
```

Review any index deletion prompt; do not force deletion. Wait for indexes to finish building before testing table lookup, scene search and canvas queries in the new project. These commands do not copy documents, users, Drive files or credentials. To roll back rules, review the previous Git version and redeploy rules only.

## Authorization and query contracts

- **Private user data:** `users/{uid}` and its `tables`, `widgets`, `asset_properties` and `widgetLinks` collections have separate grants. Never add a recursive user grant: Firestore combines matching allows with OR. Table cards are display metadata, not authorization. Admin SDK operations bypass these rules and require server-side authorization.
- **Tables:** lookup uses `slug == …` and `viewers array-contains <uid>`. Viewers can read the entire table document, including the session map. Only the owner writes the table. An editor label alone grants no extra writes.
- **Ownership and cost:** the table, owner card, root category and first scene are created in one batch (`composables/useFirestoreTable.ts`). `getAfter()` checks the resulting parent on creation. Existing child owners are authoritative: preserve them across imports and never transfer a table without reconciling its descendants. Ordinary element, category and scene updates check ownership locally, avoiding parent reads on canvas edits.
- **Viewer access:** rules are not filters. A non-owner needs viewer membership and an enabled UID session assigned to a non-deleted scene. The element query must constrain `owner` to the table owner and `enabled` to `true` (`stores/scene-store.ts`). Keep live permission checks even though dependent reads can be billed. Scene and category listing is owner-only.

## Widget links

Each `users/{uid}/widgetLinks/{linkId}` document binds one target to one Drive asset. The owner can query by `assetId` using default single-field indexing. Delete before relinking; dangling links remain readable and removable.

| Target | Document key | Fields |
| --- | --- | --- |
| `markdown`, `candela-player` | `widget:<widgetId>` | `kind`, `widgetId`, `assetId` |
| `nimble-actor` | `actor:<widgetId>:<actorId>` | `kind`, `widgetId`, `assetId`, `actorId` |

ID tokens are case-sensitive `[A-Za-z0-9_-]` strings of 1–256 characters. Creation checks the post-write widget's owner, ID, template and trash state. Nimble actors belong to `nimble-group` widgets; `stores/widget-link-store.ts` verifies membership in the actor array. Rules cannot verify Drive ownership, asset availability or the UI's Owner mode.
