# Cancel budget editing

Cancel sits beside Save and immediately discards the edit session. It restores saved items, amounts, assignments, ordering, priorities, matching rules, column visibility and allocation totals, then returns to view mode. It makes no save request and is disabled while a save is pending. The existing edit-mode toggle retains its discard confirmation.

Column preferences changed in view mode still save immediately. While editing, they belong to the draft and save atomically with the budget using an optional command field; older callers continue to preserve existing preferences. No schema migration is needed.

- [x] Add Cancel and share complete session cleanup between exit, cancellation and successful saves.
- [x] Stage column choices with draft changes and persist them in the budget transaction.
- [x] Verify discard, invalid amounts, failed saves, fresh retry identities, pending-save protection and restored allocation totals.
- [x] Verify optional column validation, older commands and failed-save atomicity in disposable PostgreSQL.

Validation: all 255 component tests passed; 26 focused budget domain/route tests passed; disposable database integration passed; web TypeScript and scoped Biome checks passed. Browser verification hid Weekly in the draft, then confirmed Cancel restored it and exited edit mode without a confirmation prompt.
