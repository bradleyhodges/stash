# Stash commit rules

These rules apply to all coding agents working in this repository. Use
Conventional Commits for every commit.

## When to commit

Unless explicitly instructed otherwise, **commit each major change to the
GitHub repository as soon as it is complete**. Apply the completion checks
in `AGENTS.md` before committing.

Major changes include the following.

- New, removed or materially changed functionality.
- Completed features, fixes and task milestones.
- Substantive refactoring, new tests or material changes to existing tests.
- Changes to configuration, build tooling, deployment or package structure.
- Prerequisites on which later work materially depends.

Commit completed prerequisites before building on them. Exploratory edits,
temporary debugging and unfinished work can wait until the change is coherent.
Exclude debugging artefacts and unrelated edits.

Assess backwards compatibility separately. Even a small fix can be breaking.

## Release notes

Before creating a commit, agents MUST read and comply with
[RELEASE_NOTES.md](./RELEASE_NOTES.md).

- Assess all changes intended for the commit against the release notes
  eligibility criteria.
- Record and validate all required release notes before committing.
- Include release notes changes in the same commit as the corresponding
  implementation changes.
- MUST NOT proceed with a commit if a mandatory release notes requirement
  remains unsatisfied.

## Message format

**Limit every line to 100 characters.** Include a header in every commit.
Leave one blank line between the header, optional body and any footer block.

```text
<type>(<scope>/<theme>): <subject>

<body>

<footer>
```

Omit unused separators and parentheses. Insert `!` immediately before the
colon for breaking changes. Follow the colon with one space.

## Type

Choose the most specific type that describes the purpose of the change.

| Type | Use for |
| --- | --- |
| `feat` | New application functionality. |
| `fix` | Correction of faulty behaviour. |
| `perf` | Performance improvements. |
| `refactor` | Restructuring application code without changing behaviour. |
| `style` | Formatting, whitespace or lint corrections with no semantic effect. |
| `test` | Adding, correcting or improving tests. |
| `docs` | Documentation-only changes. |
| `build` | Build systems, packaging or dependencies that change how the project builds. |
| `ci` | Continuous integration or delivery workflows, configuration and scripts. |
| `infra` | Operational infrastructure, deployment, monitoring, backups or recovery procedures. |
| `release` | Preparing an application release. |
| `revert` | Reversing a previous commit. Follow the revert format below. |
| `chore` | Routine maintenance for which no more specific type applies. |

**Never use `chore` for production application code.** Prefer `refactor` for
internal restructuring and `style` for formatting alone. Reserve `chore` for
routine dependency or tooling updates, ignore files and similar housekeeping.
Use `build` for build changes and `ci` for pipelines. Breaking maintenance,
such as dropping runtime support, may warrant `chore!`.

## Scope

**Include a scope** when one supported scope describes the change. Choose
the most useful term for changelog readers. Omit it when none fits.

| Scope | Applies to |
| --- | --- |
| `web` | Next.js application in `apps/web`. |
| `core` | Node.js service in `apps/server`. |
| `packages/<name>` | One shared package. Use its directory name, such as `packages/auth`. |
| `app/<area>` | Changes to a particular area of Stash functionality, as listed below. |
| `docker` | Container images, Compose configuration and container runtime tooling. |
| `script` | Top-level repository scripts in `scripts/`. |
| `release-notes` | Versioned release notes and the release catalogue. |
| `major` | Reserved for the exact combination `release(major)`. |

### Application areas

Prefer `app/<area>` for changes to a feature as a whole. Use a technical
scope for work specific to a service, application or package.

Supported areas are `accounts`, `assets`, `auth`, `bills`, `budget`, `dashboard`,
`goals`, `history`, `income`, `investments`, `liabilities`, `payees`, `planning`,
`property`, `rules`, `settings`, `super`, `transactions` and `vehicles`.

### Themes

Append a supported theme when applicable. Use at most one slash inside
the parentheses.
Never append a theme to `packages/<name>`, `app/<area>` or `major`.

| Category | Supported themes |
| --- | --- |
| Presentation | `animation`, `layout`, `ui`, `forms`, `style`, `assets` |
| Application logic | `functionality`, `hooks`, `state`, `context`, `localisation` |
| Interfaces and data | `api`, `http`, `proxy`, `schemas`, `service-worker` |
| Operations | `logging`, `diagnostics`, `maintenance`, `startup` |
| Shared code | `utilities`, `common` |
| Restricted | `services` applies only to core services. Use `setup` only for Stash setup screens, tasks or related logic. |

## Subject, body and footer

- **Subject.** Begin with a lower-case imperative verb in the present tense.
  Summarise the change and omit the final full stop.
- **Body.** Where useful, describe the change in the imperative present tense.
  Explain the previous behaviour and the motivation.
- **Footer.** Record breaking changes. Include a
  [closing reference](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue)
  for each issue fully resolved by the commit, such as `Closes #42`.

### Example headers

```text
feat(web/setup): add the user invitation form
fix(packages/auth): refresh expired session tokens
refactor(core/services): simplify job registration
perf(app/transactions): reduce merchant lookup time
test(web): cover redirects after sign-in
docs(release-notes): document the backup changes
build(docker): include the production web bundle
ci: run type checks on pull requests
chore: update development dependencies
```

### Example with a body and issue reference

```text
fix(app/budget): preserve excluded payment dates when editing a bill

Retain the existing exclusions when the editor omits the field.
Previously, saving an unrelated change restored excluded payments.

Closes #42
```

## Breaking changes

For every incompatible change, use both `!` in the header and a literal
`BREAKING CHANGE:` footer. Explain the incompatibility and any migration
steps. The following example illustrates a hypothetical endpoint removal.

```text
fix(core/api)!: remove the legacy status endpoint

BREAKING CHANGE: Replace requests to /status with requests to /health before upgrading.
Resolves #3
```

The release workflow turns breaking changes into major version bumps.
The reserved `release(major)` form alone does not trigger a major bump.
See `docs/agents/RELEASING.md` for release preparation and publishing.

## Reverts

Use `revert: <original header>`, retaining the original scope. Include
`This reverts commit <hash>.` in the body with the full original SHA.

If necessary, shorten the original subject to meet the line limit and include
the complete original header in the body, wrapped to fit. For a breaking
revert, use `revert!:` and include the breaking change footer.

```text
revert: feat(web/setup): add the user invitation form

This reverts commit 0123456789abcdef0123456789abcdef01234567.
```