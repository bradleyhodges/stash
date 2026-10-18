# Biome findings tool

`pnpm lint:biome` checks the repository and saves a complete, queryable snapshot at
`docs/biome/latest.json`. It does not modify source files. A successful report exits
with `0` even when Biome finds errors: collecting those errors is its purpose.

## Agent workflow

```sh
pnpm lint:biome
pnpm lint:biome summary
pnpm lint:biome list --severity error --limit 20
pnpm lint:biome list --rule noUnsafeOptionalChaining
pnpm lint:biome list --file apps/web --limit 20
pnpm lint:biome list --id <finding-id>
```

1. Scan once, then use the summary to choose a coherent batch by rule or file.
   Errors come first. Rule groups include counts and the number of affected files.
2. Query the saved report instead of reading the whole JSON into context or
   rerunning the full scan for each finding. `list` defaults to 20 results, caps
   pages at 100, and returns `total` and `nextOffset`. Pass `--offset` with the same
   filters to continue a page. Filters combine; paths use repository-relative
   file names or directory prefixes, and rules accept a full category or basename.
3. Read the referenced source and make a focused fix. Findings include their
   severity, category (`rule`), message, positions, and Biome's additional advice.
   A rule name alone does not establish whether an automatic fix is safe. For
   richer formatting diffs or rule explanations, run Biome directly on that file.
4. Validate the edited scope, then refresh the full report after a completed
   batch. Every scan replaces the snapshot; a scoped scan is **not merged** into
   the previous repository report. Queries always include scope and timestamp.

```sh
pnpm lint:biome --check apps/web/path/to/file.tsx
pnpm lint:biome
```

Use `node scripts/biome-check/index.cjs list ...` if consuming stdout as JSON
without a package manager's command banner. `summary` and `list` do not run Biome.
The saved report is compact JSON intended for tooling; these commands pretty-print
only the requested data. `summary` includes every rule group and the top 20 files.

## Reporting guarantees

- Uses the locally installed Biome version and the repository's `biome.json`.
- Executes the launcher without a shell or another package-manager invocation.
  Quoted paths with spaces or shell metacharacters are passed as arguments.
- Removes the old 200-diagnostic cap and keeps syntax errors visible. Coverage
  still follows Biome's configured exclusions and file limits; `biomeSummary`
  preserves skipped-file and other execution counts.
- Validates the experimental JSON reporter's shape and counts. Truncated,
  inconsistent, or unsupported reports fail explicitly instead of becoming an
  apparently empty work queue.
- Sorts findings by severity, rule, path, and position. IDs remain stable for
  unchanged diagnostics across runs, regardless of discovery order. Editing a
  message or moving its location changes its ID; IDs are not permanent task IDs.
- Publishes one snapshot atomically after successful validation. A failed run
  preserves the previous snapshot and says so; check the timestamp after failures.
- Generated reports are excluded from Git and Biome to avoid reporting on reports.
  Existing timestamped reports are left alone; the new tool never reads them.
- Applies a two-minute execution timeout and bounds captured CLI output. It adds
  no dependencies and supports Node 18 or newer, as specified by the repository.

Exit codes:

| Code | Meaning |
| --- | --- |
| `0` | Report generated or saved-report query succeeded |
| `1` | `--check` generated a report containing errors |
| `2` | Invalid arguments, execution failure, or unusable report |

Warnings remain visible but do not make `--check` fail. `pnpm lint` retains its
existing behavior. Use `pnpm lint:biome --help` for the full interface.

## Tests

```sh
node --test scripts/biome-check/index.test.cjs scripts/biome-check/report.test.cjs
```

Integration tests run the installed Biome against isolated temporary repositories,
including more than 200 findings, syntax errors, invalid configuration, paths with
spaces, and repeated scans. Unit tests cover reporter validation and filtering.
