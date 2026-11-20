# bump-kumo-ui

`pnpm bump-kumo-ui` keeps the vendored copy of
[`@cloudflare/kumo`](https://github.com/cloudflare/kumo) in
`packages/design-system/components/kumo` up to date **without discarding the
changes you have made to it**.

```text
pnpm bump-kumo-ui [options]
```

## How it works

1. **Resolve** the target version from the npm registry (honours
   `npm_config_registry`; falls back to the repository's git tags if the
   registry is unreachable).
2. **Fetch** the base and target source as blob-filtered, sparse, shallow git
   clones. Snapshots are cached in `node_modules/.cache/kumo-sync`, so repeat
   runs are instant and `--offline` works. Line-ending conversion is disabled
   for these clones, so a global `core.autocrlf=true` cannot inject spurious
   changes.
3. **Normalise** the base, the target and your local file through the same
   pipeline as `pnpm format` — Prettier with the Tailwind plugins (using
   `scripts/format-tailwind/prettier.config.cjs`), then
   `biome check --write --unsafe`. Upstream uses 2-space indentation and its
   own class order; without this step every line differs and every merge
   conflicts. Formatter output is cached by content and toolchain fingerprint.
4. **Plan** each file (see the table below) and three-way merge where both
   sides changed (`git merge-file`, zealous diff3, histogram diff where your
   git supports it).
5. **Auto-resolve** hunks that only look conflicting: both sides made the
   same change; upstream only re-wrapped code, reordered Tailwind classes or
   reworded comments (yours is kept); or your side only reformatted (upstream
   is taken). Your comments are never discarded automatically.
6. **Apply** as a transaction: every affected file is backed up first, writes
   are atomic (temp file + rename, with retries for Windows file locks), and
   any failure or Ctrl+C restores everything. The manifest is written last.

| Situation for a file you have installed           | Outcome                                  |
| ------------------------------------------------- | ---------------------------------------- |
| You deleted it                                    | Stays deleted; recorded in `ignore`      |
| Upstream did not change it (or only reformatted)  | Untouched                                |
| You never changed it                              | Fast-forwarded to the new version        |
| Both of you changed it                            | Merged; genuine conflicts get markers    |
| Upstream removed it, you never changed it         | Deleted                                  |
| Upstream removed it, you customised it            | Kept and no longer tracked               |

New upstream files are added only when their component folder is already
installed (e.g. a new file in `components/chart/`). Components you do not
have are listed as *Available* and installed on request with `--add`.

## Conflicts

By default, genuinely conflicting hunks are written **in place** with
standard diff3 markers, including the common-ancestor section:

```text
<<<<<<< local components/text/text.tsx
your version
||||||| kumo@2.2.1
what both of you started from
=======
upstream's version
>>>>>>> kumo@2.17.0
```

VS Code offers *Accept Current / Incoming / Both* on these. Review copies
(`<file>.base`, `<file>.upstream`, `<file>.merged`) and a `CONFLICTS.md`
index are written to `.kumo-incoming/<version>/`, which is git-ignored and
regenerated every run. Once the markers are gone, run the sync again: it
confirms the files are resolved and refuses to proceed while any remain.

Other modes, via `--conflicts <mode>`:

| Mode       | Behaviour                                                              |
| ---------- | ---------------------------------------------------------------------- |
| `markers`  | Default. Markers in place; the file's base advances to the new version. |
| `keep`     | Conflicted files are left untouched and keep their old base, so the upstream change is offered again next run (nothing is lost). |
| `abort`    | If anything conflicts, write nothing except the review copies.         |
| `ours`     | Resolve every remaining conflicting hunk in favour of your code.       |
| `theirs`   | Resolve every remaining conflicting hunk in favour of upstream.        |
| `union`    | Keep both sides of every remaining conflicting hunk.                   |

`--prefer-upstream <glob>` and `--prefer-local <glob>` apply `theirs` /
`ours` to matching files only — hunk by hunk, so your non-conflicting
changes in those files are still kept. `--force-css` is shorthand for
`--prefer-upstream "**/*.css"`.

## The manifest

`.kumo-sync.json` records the synced version and, for every tracked file, the
upstream version it is reconciled against (`base`). Per-file bases are what
make `--conflicts keep` and partial syncs safe. Version-1 manifests are
migrated automatically on the next run.

`ignore` lists upstream paths you removed (`components/combobox/**`, or exact
paths). It is maintained automatically, can be edited by hand, and entries
are dropped when you re-install something with `--add`.

## Common tasks

| Command                                                 | Purpose                                         |
| ------------------------------------------------------- | ----------------------------------------------- |
| `pnpm bump-kumo-ui --dry-run`                           | Preview the plan; exit code 3 means conflicts.   |
| `pnpm bump-kumo-ui`                                     | Sync to `latest`.                                |
| `pnpm bump-kumo-ui --version 2.18.0`                    | Sync to a specific version or dist-tag.          |
| `pnpm bump-kumo-ui --add "components/combobox/**"`      | Install a component you do not have yet.         |
| `pnpm bump-kumo-ui --base 2.2.1 --dry-run`              | Re-plan assuming your copy came from 2.2.1 (fix a wrong base, or adopt a copy without a manifest). |
| `pnpm bump-kumo-ui --conflicts keep`                    | Take everything that merges cleanly; retry the rest later. |
| `pnpm bump-kumo-ui --report kumo-sync.json --dry-run`   | Machine-readable plan (for CI).                 |

## Safety

- Refuses to run over uncommitted changes in the target folder (git is the
  undo button: `git checkout -- packages/design-system/components/kumo`).
  Override with `--allow-dirty`.
- A lock prevents concurrent runs; a lock left by a crashed run is broken
  automatically.
- Refuses to downgrade without `--allow-downgrade`.
- Never re-creates deleted files, never deletes files that are not tracked,
  and never writes outside the target folder (paths are validated).
- The last five pre-sync backups are kept in
  `node_modules/.cache/kumo-sync/backups`.

## Exit codes

| Code | Meaning                                         |
| ---: | ----------------------------------------------- |
|    0 | Synced, or already up to date                   |
|    1 | Failure (network, git, file system)             |
|    2 | Invalid arguments or unsafe repository state    |
|    3 | Conflicts need resolving (or would, in a dry run) |
|  130 | Interrupted; nothing partial was left behind    |

## Development

```text
node --test "scripts/kumo-ui/lib/*.test.mjs"
```

What is synchronised (upstream folders, exclusions, target path, cache
location, time-outs) lives in `lib/config.mjs`.
