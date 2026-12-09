# Stash release notes

Add approved Stash release notes as `major.minor.patch.json` files and import them
into `index.ts`, keyed by filename. Explicit imports work in Next.js and make the
published catalogue reviewable. Files must pass `releaseNotesFileSchema` in
`packages/shared/src/release-notes.ts`.

Only register completed Stash notes in the catalogue; draft files are not bundled.
Until Stash notes are published, the dialog shows its empty state and does not open
automatically.

Existing accounts are marked `legacy` by database migration 0008. New accounts
start at the installed version on their first release-note state read. Dismissals
are stored per account. Automatic opening follows the imported policy: new stable
minor releases and changed prerelease builds with matching notes, including
unsuffixed `0.x.y` alpha releases. Stable patch-only
updates remain available through the manual dialog.
