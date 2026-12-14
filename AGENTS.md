# Stash repository instructions

These instructions apply to all coding agents working in this repository.

## Before starting work

**Read and follow `docs/agents/COMMIT_RULES.md` before any other work**, including
running commands, generating code or modifying files.

Agents MUST read and comply with the applicable instruction files before
performing the corresponding activity.

The following guides are mandatory whenever their scope applies.

| Before | Read and apply |
| --- | --- |
| Writing or modifying TypeScript, TSX or JSX | `docs/agents/CODE_STYLE.md` |
| Designing or changing UI components or CSS | `docs/style-guide.md` |
| Assessing, writing, or modifying release notes | `docs/agents/RELEASE_NOTES.md` |
| Preparing or publishing a release | `docs/agents/RELEASING.md` |

## Implementation

- **Never run ESLint.** Use Biome for linting.
- Reuse existing UI components wherever suitable.
- Justify any new production dependency.
- Include a new or updated migration with every database schema change.
- Prefer guard clauses and early returns. Omit braces for single-statement
  conditions where permitted.
- Keep ordinary imports together. Separate import and export blocks with one
  blank line. Leave one blank line after top-level directives and after
  `import "server-only"`.

### JSX and Next.js components

- Group related components by layout, feature or application area. Choose
  directory names that make each component's place in the application clear.
- Split large or complex components into focused files where this improves
  readability or maintenance. Nest related child components when they form
  a distinct group. Avoid unnecessary files and directory levels.
- Use `index.tsx` for the main component in each group, including nested groups.
- Keep filenames short and descriptive. Omit context supplied by the directory.
  Prefer `backups/jobs.tsx` over `backups/backup-jobs.tsx`.

```text
components/settings/application/backups/
├── index.tsx
├── archives.tsx
├── jobs.tsx
├── panel.tsx
└── preferences/
    ├── index.tsx
    └── fields.tsx
```

## Completing a change

Unless explicitly instructed otherwise, **commit each major change to the
GitHub repository as soon as it is complete**. Follow the repository's
Conventional Commits rules for every commit.

Major changes include completed milestones and prerequisites for subsequent
work. Exploratory edits and work in progress may remain uncommitted until
they form part of a coherent change.

Perform these checks before each commit wherever practicable.

1. Check the change against the applicable guides. For TypeScript, TSX and
   JSX, review substantive functions for meaningful JSDoc and ensure comments
   explain the intent of each significant operation in sequence.
2. Format affected files and run relevant lint checks, type checks and tests.
3. Review the staged diff for completeness and coherence.
   Exclude temporary files, debugging edits and unrelated changes.

## Commands

| Task | Command or workflow |
| --- | --- |
| Install dependencies | `pnpm install` |
| Format code | `pnpm format` |
| Build a local Docker image | `pnpm build` |
| Preview or publish a stable release | **Release Stash** in GitHub Actions |

### Working through Biome findings

1. Run `pnpm lint:biome` to generate a fresh report. Use
   `pnpm lint:biome summary` to select a batch by rule or file.
2. Retrieve only the findings you need. Start with
   `pnpm lint:biome list --severity error --limit 20` or filter by
   `--rule <name>` or `--file <path>`. Follow `nextOffset` for further results.
3. Read the affected source, fix the batch and validate it with
   `pnpm lint:biome --check <paths...>`.
4. Rerun `pnpm lint:biome` after each batch. Queries read the saved snapshot,
   which a scoped scan replaces in full.

Report generation succeeds even with findings. In `--check` mode,
exit code `1` indicates reported errors and `2` indicates a tool failure.
See `scripts/biome-check/README.md` for the reporting contract and query options.

## Project layout

The pnpm workspace contains applications in `apps/*` and shared packages
in `packages/*`.

### Applications

| Directory | Responsibility |
| --- | --- |
| `apps/web` | Next.js App Router finance UI and API routes. |
| `apps/server` | Node.js core service. Proxies traffic to the separate Next.js process and handles setup, maintenance, backups and scheduled jobs. |
| `apps/docs` | User-facing Mintlify documentation, MDX pages, navigation and site validation. |

### Shared packages

| Directory | Responsibility |
| --- | --- |
| `packages/auth` | NextAuth configuration, identity and sessions. |
| `packages/crypto` | Server-side encryption and decryption using the instance key. |
| `packages/database` | PostgreSQL schema, Drizzle migrations and queries for financial records, jobs and instance settings. |
| `packages/dayjs` | Shared Day.js instance, plugins and locales. |
| `packages/design-system` | Reusable UI components, hooks, providers, styles, fonts and branding. |
| `packages/email` | React Email templates, rendering and delivery through Resend. |
| `packages/network` | Outbound HTTP clients that respect instance DNS and timeout settings. |
| `packages/next-config` | Shared Next.js configuration. |
| `packages/notifications` | Preferences, digest scheduling and delivery across channels. |
| `packages/observability` | Sentry instrumentation and structured logging for web and core. |
| `packages/redbark` | Server-side Redbark client, types and OpenAPI specification. |
| `packages/security` | Arcjet request protection and Nosecone security headers. |
| `packages/seo` | Page metadata and JSON-LD structured data. |
| `packages/setup` | Setup and recovery schemas, database setup SQL and Stash Pro licence helpers. |
| `packages/shared` | Browser-safe domain types, validation schemas, identifiers and constants shared by web and core. |
| `packages/txn-merchant` | Merchant catalogue, matching rules and icons for transaction identification. |
| `packages/typescript-config` | TypeScript presets for the base project, Next.js and React libraries. |

### Tooling and documentation

| Path | Responsibility |
| --- | --- |
| `docker/` | Container entrypoint, process supervisor, database initialisation, health checks and runtime tests. |
| `Dockerfile`, `docker-compose.yaml` | Image and Compose service definitions. |
| `docs/` | Internal engineering documentation. See `docs/agents/` for conventions and `docs/superpowers/` for specifications and plans. |
| `release-notes/` | Versioned release notes and the application's release catalogue. |
| `scripts/` | Docker builds, lint reports, asset optimisation, rate history and versioning. |
| `.github/workflows/` | Repository checks, releases and Next.js bundle analysis. |
| `.husky/` | Git hook installation, staged-file linting, commit message validation and automatic version bumps. |
| `.agents/skills/` | Project-local agent skills. |
| `.deepsec/` | DeepSec scanner configuration and project-specific matchers. |
| `.vscode/` | Shared VS Code settings and extension recommendations. |