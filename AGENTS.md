# AGENTS.md

# Repository-Specific Instructions

## Project layout

- `apps/web`: main web application.
- `packages/analytics`: analytics utilities.
- `packages/auth`: authentication utilities.
- `packages/database`: database schema and query layer.
- `packages/design-system`: shared design system parts for the repository - components, hooks, utils, etc.
- `packages/internationalization`: internationalization utilities.
- `packages/next-config`: shared next.js configuration for all apps.
- `packages/observability`: observability (Sentry) hooks, utilities, configuration, etc.
- `packages/security`: security utilities.
- `packages/seo`: SEO utilities.
- `packages/storage`: shared storage utilities - mostly Supabase Storage.
- `packages/typescript-config`: shared TypeScript configuration for the repository.
- `workers`: source code for Cloudflare workers which support the apps.
- `scripts`: development and deployment utility scripts for the repository.

## Commands

- Install dependencies with `pnpm install`.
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

After each major change, the agent must commit the completed changes to the GitHub repository.

A “major change” includes, but is not limited to:

- Adding, removing, or materially changing application functionality.
- Refactoring a meaningful area of the codebase.
- Updating configuration, build tooling, deployment logic, or package structure.
- Adding or materially changing tests.
- Implementing a requested feature, fix, or task milestone.

Minor exploratory edits, temporary debugging changes, or work-in-progress changes do not need to be committed until they form part of a coherent completed change.

## Commit Message Format

All commits must use the Conventional Commits format:

```text
<type>(<scope>): <brief description>
```

Examples:

```text
feat(apps/web): add user invitation flow
fix(packages/api): correct token refresh handling
refactor(apps/www): simplify role permission checks
chore(repo): update dependency lockfile
test(apps/web): add coverage for login redirects
docs(repo): update local development instructions
```

## Scoping Rules

Where a change only affects a particular app, package, service, or logical area, the commit message must include an appropriate scope.

Preferred scope examples:

```text
apps/web
packages/ai
packages/analytics
packages/auth
packages/database
packages/design-system
packages/next-config
packages/observability
packages/security
packages/payments
packages/rate-limit
packages/seo
packages/storage
packages/typescript-config
infra
repo
docs
```

For example:

```text
feat(apps/web): add dashboard activity feed
fix(packages/design-system): prevent modal focus trap regression
chore(infra): update docker compose healthchecks
```

If a change is repository-wide and no narrower scope is appropriate, use a broad scope such as:

```text
chore(repo): update workspace configuration
refactor(repo): standardise linting rules
```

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