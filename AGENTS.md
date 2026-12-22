## Firestore

- Treat `firestore.rules` as the source of truth for client authorization. Read `docs/firestore.md` before changing document paths, ownership, queries, or batches. Review rules and index requirements alongside schema changes.
- Preserve immutable ownership and the local checks on frequent canvas updates. Test changed rules against the emulator, including denied operations and actual client queries.
- Never deploy Firebase changes or modify remote rules or indexes without explicit user authorization. Keep credentials and database exports out of Git.

## UI practices

Read and follow [DESIGN.md](DESIGN.md) before designing or changing the UI.

## Commits

Use Conventional Commits: `<type>(<optional scope>): <short imperative summary>`. For example, `fix(deps): update vulnerable transitive dependencies` or `docs: clarify commit conventions`.