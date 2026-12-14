# Stash release notes

Create a `major.minor.patch.json` file and import it into `index.ts`, keyed by
version. Explicit imports work in Next.js and make the catalogue reviewable.
Files must pass `releaseNotesFileSchema` in
`packages/shared/src/release-notes.ts`.

For editor validation and completion, include `"$schema": "./schema.json"` at
the top of each new file. For example, a patch release could look like this.

```json
{
    "$schema": "./schema.json",
    "version": "1.2.1",
    "published": false,
    "changes": [
        {
            "type": "fix",
            "text": "Keep the selected payee when editing a transaction",
            "refs": ["#123"]
        }
    ]
}
```

Only `x.y.0` files can include a `headline` and `highlights`. The release
script requires both when publishing a stable `vX.Y.0` tag from `v1.0.0`
onwards. Prerelease tags can use the same file before those fields are ready.

Keep `published` set to `false` and omit `date` during development. A draft can
start with an empty `changes` array. Add at least one change before previewing
or publishing. What's New only displays published entries.

The release workflow sets `published` to `true` and supplies the UTC date for
the image build. It pushes the dated notes to `stable` after both image tags
have been pushed. Previews leave the file untouched.

The original `0.8.2.json` predates the flag. The catalogue and release
scripts recognise that archived file as published when they read it.

Existing accounts are marked `legacy` by database migration 0008. New accounts
start at the installed version on their first release-note state read. Dismissals
are stored per account. Automatic opening follows the imported policy: new stable
minor releases and changed prerelease builds with matching notes, including
unsuffixed `0.x.y` alpha releases. Stable patch-only
updates remain available through the manual dialog.
