# AGENTS.md

# Repository-Specific Instructions

## Project layout

The pnpm workspace includes the applications in `apps/*` and the shared packages in `packages/*`.

### Applications

| Directory | Responsibility |
| --- | --- |
| `apps/web` | Next.js App Router application, including the finance UI and its API routes. |
| `apps/server` | Node.js core service. Proxies web traffic to the separate Next.js process and runs setup, maintenance, backups and scheduled jobs. |
| `apps/docs` | User-facing Mintlify documentation site, including MDX pages, navigation and site validation. |

### Shared packages

| Directory | Responsibility |
| --- | --- |
| `packages/auth` | NextAuth configuration, user identity and session handling. |
| `packages/crypto` | Server-side encryption and decryption with the instance encryption key. |
| `packages/database` | PostgreSQL schema, Drizzle migrations and queries for financial records, jobs and instance settings. |
| `packages/dayjs` | Shared Day.js instance, plugins and locale configuration. |
| `packages/design-system` | Reusable UI components, hooks, providers, styles, fonts and branding assets. |
| `packages/email` | React Email templates, message rendering and email delivery through Resend. |
| `packages/network` | Outbound HTTP clients that apply instance DNS and timeout settings. |
| `packages/next-config` | Shared Next.js configuration. |
| `packages/notifications` | Notification preferences, digest scheduling and delivery across channels. |
| `packages/observability` | Sentry instrumentation and structured application logging for web and core. |
| `packages/redbark` | Server-side Redbark API client, types and OpenAPI specification. |
| `packages/security` | Arcjet request protection and Nosecone security header configuration. |
| `packages/seo` | Page metadata and JSON-LD structured data. |
| `packages/setup` | Setup and recovery input schemas, database setup SQL and Stash Pro licence helpers. |
| `packages/shared` | Browser-safe domain types, validation schemas, identifiers and constants shared by web and core. |
| `packages/txn-merchant` | Merchant catalogue, matching rules and icons used to identify merchants from transactions. |
| `packages/typescript-config` | TypeScript configuration presets for the base project, Next.js and React libraries. |

### Repository tooling and documentation

| Path | Responsibility |
| --- | --- |
| `docker/` | Container entrypoint, process supervisor, database initialisation, health checks and runtime tests. The root `Dockerfile` and `docker-compose.yaml` define the image and Compose services. |
| `docs/` | Internal engineering documentation, including agent conventions in `docs/agents/` and design specifications and plans in `docs/superpowers/`. |
| `release-notes/` | Versioned release notes and the catalogue used by the application. |
| `scripts/` | Repository utilities for Docker builds, lint reporting, asset optimisation, rate history and versioning. |
| `.github/workflows/` | GitHub Actions workflows for repository checks and Next.js bundle analysis. |
| `.husky/` | Git hook installation, staged-file linting, commit-message validation and automatic version bumps. |
| `.agents/skills/` | Project-local agent skills. |
| `.deepsec/` | DeepSec scanner configuration and project-specific matchers. |
| `.vscode/` | Shared VS Code settings and extension recommendations. |

## Commands

- Install dependencies with `pnpm install`.
- Build a local Docker image with `pnpm build`. Preview and publish stable releases
  using the **Release Stash** GitHub Actions workflow. See `docs/agents/RELEASING.md`.
- Run formatting with `pnpm format`.

## Working through Biome findings

- Run `pnpm lint:biome` to collect a fresh report, then `pnpm lint:biome summary`
  to choose a coherent batch by rule or file.
- Use `pnpm lint:biome list --severity error --limit 20`, `--rule <name>`, or
  `--file <path>` to retrieve only the relevant findings. Continue with the
  returned `nextOffset`; avoid loading the entire report into context.
- Read the source, fix the batch, and validate with
  `pnpm lint:biome --check <paths...>`. Refresh the full report after the batch;
  a scoped scan replaces the saved snapshot rather than merging with it.
- Report generation succeeds even with findings. `--check` exits with 1 for
  reported errors; exit 2 means the tool failed. Queries use the saved snapshot.
- See `scripts/biome-check/README.md` for the reporting contract and query options.

## Code Style

All TypeScript and TSX implementations MUST comply with
the conventions defined in `docs/agents/CODE_STYLE.md`.

Before generating or modifying TypeScript code, read
`docs/agents/CODE_STYLE.md` and apply its requirements.

In particular:
- Prefer const-assigned arrow function expressions.
- Document substantive functions using JSDoc.
- Use narrative comments for meaningful implementation steps.
- Use four-space indentation.
- Separate logical operations with blank lines.
- Prefer guard clauses and early returns.
- Omit braces for single-statement conditions where permitted.

## Repository-specific rules

- Use existing UI components before creating new ones. Avoid using the 
  packages/design-system/components/ui/legacy components - we are moving away from the 
  legacy components. All others are acceptable.
- Do not add production dependencies without justification.
- Do not modify database schema without adding or updating the corresponding migration.
- Commit each major coherent change using Conventional Commits in accordance with the below 
  instructions.
- Typescript functions should be arrow functions and require JSDoc/TSDoc comments for 
  human DX and tight IDE integration.
- Typescript functions should include step-by-step explanatory comments where appropriate 
  so that human developers conducting code reviews/walkthroughs can understand exactly what 
  is happening, why, and how it relates to the purpose of the function/code.
- Import and export blocks should be separated by an empty newline. `"use client"`, 
  `import "server only"`, and related top-of-file directives should also be separated 
  from the code below it by a blank new line.

## Repository Contribution Instructions

These instructions apply to all automated coding agents working in this repository, including Codex and similar agentic development tools.

## Git Commit Expectations

All commits MUST comply with the conventions defined in `docs/agents/COMMIT_RULES.md`.

Before generating or modifying any code, running any commands, making any changes to the repo, or starting work
on your task, read `docs/agents/COMMIT_RULES.md` and apply its requirements.

Most importantly, after each major change, the agent must commit the completed changes to the GitHub repository.

Minor exploratory edits, temporary debugging changes, or work-in-progress changes do not need to be committed until they form part of a coherent completed change.

## Commit Hygiene

Before committing, the agent should make reasonable efforts to ensure that:

- The change is complete and coherent.
- Formatting has been applied where applicable.
- Relevant tests, type checks, or lint checks have been run where practical.
- Temporary files, debug statements, and unrelated edits are not included.
- The commit contains only the files relevant to the completed change.

## Agent Behaviour

Agents should treat committing as part of the normal completion process for substantial repository changes.

Unless explicitly instructed otherwise, agents should not leave completed major changes uncommitted.
