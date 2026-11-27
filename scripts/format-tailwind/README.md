# format-tailwind

`pnpm format` sorts (and canonicalises) Tailwind classes with Prettier, then
applies Biome's safe and unsafe fixes. It is the "make everything tidy" button
for humans, and CI runs it as the **Format check** step.

```text
pnpm format [scope | target ...] [options]
```

## Pipeline

1. **Resolve targets** from `config.mjs`. Explicit targets that are absent
   from the checkout (for example `apps/pro` and `workers/` in CI, which are
   separate repositories) are skipped with a notice. Workers are discovered
   automatically.
2. **Discover files** (`.js`, `.jsx`, `.ts`, `.tsx`, `.css`) in each target,
   honouring `.gitignore` and `.prettierignore` from the scope directory down
   to the target and in nested folders, plus built-in exclusions for
   dependencies and generated output (`node_modules`, `.next`, `dist`,
   `.wrangler`, `worker-configuration.d.ts`, `*.min.js`, …). Symbolic links
   are never followed. Files over 1 MiB or not valid UTF-8 are skipped.
3. **Probe Prettier** once per configuration. This proves that the plugins
   and the target's Tailwind stylesheet load before any file is touched.
4. **Format with Prettier** in parallel, behind a progress bar. Files that
   are edited while they are being formatted are left alone and reported.
5. **Run Biome** (`biome check --write --unsafe --skip-parse-errors`) across
   the repository, or only the selected targets when you narrow the scope.
   Folders with their own root `biome.json` are checked separately (see
   below).

## Examples

| Command | What it does |
| --- | --- |
| `pnpm format` | Format every scope, then run Biome repository-wide. |
| `pnpm format apps workers` | Only the apps and workers scopes. |
| `pnpm format apps/web` | Only one target (`web` also works when unique). |
| `pnpm format --files <path...>` | Format only explicit files (used by lint-staged). |
| `pnpm format packages --check` | Preview changes in packages; write nothing. |
| `pnpm format --list` | Show every scope and target and whether it exists. |
| `pnpm format --no-biome -v` | Prettier only, listing every changed file. |

Scopes can also be passed as `--scope apps,workers` or repeated `-s` flags.
Aliases: `app`, `package`/`pkg`, `worker`.

## Options

| Option | Description |
| --- | --- |
| `-s, --scope <list>` | Comma-separated scopes; may be repeated. |
| `--files <path...>` | Format only the listed files; files outside Tailwind targets still receive Biome fixes. |
| `--check` | Report what would change; write nothing. |
| `--no-prettier` | Skip the Prettier (Tailwind) phase. |
| `--no-biome` | Skip the Biome phase. |
| `--no-cache` | Re-check every file, ignoring the cache. |
| `-j, --concurrency <n>` | Files formatted in parallel (1–64, default 8). |
| `--bail` | Stop at the first failure and skip Biome. |
| `--list` | List the resolved targets and exit. |
| `-v, --verbose` | List every changed file, Biome diagnostic, and code frame. |
| `-q, --quiet` | Only print problems and the summary. |
| `--no-color` | Disable colours (`NO_COLOR` and `FORCE_COLOR` are honoured). |
| `-h, --help` | Show help. |

Spinners and the progress bar only appear in an interactive terminal. In CI,
pipes, and dumb terminals the output is plain, line-by-line text.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success. |
| `1` | Prettier could not parse a file, Biome left errors, or (`--check`) files need formatting. |
| `2` | Invalid usage, or a tool failed (missing dependency, plugin failure, Biome crash). |
| `130` | Interrupted. The first Ctrl+C finishes in-flight files and saves the cache; a second one exits immediately. |

## Configuration

Edit `config.mjs` to add a target, change file types, or adjust exclusions:

```js
apps: {
    directory: "apps",
    targets: [
        // Point a target at its own Tailwind v4 entry stylesheet.
        { name: "web", stylesheet: "apps/web/app/styles.css" },
        { name: "docs" },
    ],
},
```

Prettier options live in `prettier.config.cjs`. Its `tailwindStylesheet`
(the design system's `globals.css`) is the default for targets that do not
set their own.

## How Prettier and Biome share the work

The two tools overlap, so the script assigns each one a job:

- **Prettier owns Tailwind classes.** `prettier-plugin-tailwindcss` sorts
  classes using the project's real theme, including `@apply` in CSS and the
  `clsx`, `cva`, `tw`, and `cn` helpers. Biome's `useTailwindSortedClasses` uses a
  different, theme-unaware order, so this script runs Biome with
  `--skip=nursery/useTailwindSortedClasses`; otherwise Biome would undo the sort on
  every run.
- **Biome owns layout.** Biome runs last and disagrees with Prettier on some
  line breaking (mostly CSS). When Prettier's output differs from a file only
  in whitespace, the file is left as it is instead of being rewritten by
  Prettier and then rewritten back by Biome on every run.

## Standalone Biome projects

Some Workers (currently `workers/logo-services` and `workers/pro-services`)
are separate repositories with their own `biome.json`. Biome 2 refuses to run
when it finds a second root configuration inside the paths it scans, so the
script finds these projects first. It runs Biome inside each one with that
project's own configuration, which is what their own `lint` scripts do, and
leaves them out of the repository-wide run. Add `"root": false` to a nested
`biome.json` if it should instead inherit the root configuration.

## Tailwind stylesheets

Both Tailwind plugins need the project's entry stylesheet. Without it they
fall back to stock Tailwind: custom utilities sort as unknown classes, and
the canonicaliser rewrites classes against the wrong theme. For example,
`rounded-[0.5rem]` becomes `rounded-lg`, but this repository defines
`--radius-lg` as `var(--radius)`.

If a stylesheet cannot be loaded (for example after a broken install), the
affected targets fall back to Tailwind's default theme with canonicalisation
switched off, and the run prints a warning. Class order may then differ
slightly, but no class is rewritten against the wrong theme.

`prettier-plugin-tailwindcss-canonical-classes@0.1.6` cannot currently load
this repository's stylesheet. Its resolver ignores the `style` export
condition, so `@import "@heroui/styles"` resolves to JavaScript. The plugin
swallows that error, so the script detects it and prints a notice.
Canonicalisation stays inactive (and safe) until the plugin is fixed. Run
with `DEBUG=1` to see the plugin's own error.

## Cache

Results are cached in `node_modules/.cache/format-tailwind/prettier.json`. A
file is skipped only when its contents and resolved options (including a hash
of the Tailwind stylesheet and its local imports) are unchanged. Upgrading
Prettier or a plugin, or editing `prettier.config.cjs`, invalidates every
entry. Use `--no-cache` to bypass the cache for a run.

## Tests

```sh
node --test "scripts/format-tailwind/**/*.test.mjs"
```

## Troubleshooting

- **`The "ora" package is not installed`.** Run `pnpm install` at the
  repository root.
- **`Prettier could not load its plugins`.** Run `pnpm install`. The error
  names the package that could not be resolved.
- **A file is reported as formatted on every run.** Prettier and Biome
  disagree about it beyond whitespace. Run with `--verbose` to find it.
- **`edited mid-run`.** You saved the file while it was being formatted. Run
  the command again.
