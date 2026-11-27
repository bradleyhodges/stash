# COMMIT_RULES.md

These instructions apply to all automated coding agents working in this repository, including Codex and similar agentic development tools.

## Git Commit Expectations

After each major change, the agent must commit the completed changes to the GitHub repository.

A “major change” includes, but is not limited to:

- Adding, removing, or materially changing application functionality.
- Refactoring a meaningful area of the codebase.
- Updating configuration, build tooling, deployment logic, or package structure.
- Adding or materially changing tests.
- Implementing a requested feature, fix, or task milestone.
- Making a change which a subsequent or planned change requires before it can 
  be implemented, or will rely on in a meaningful way to work.

Minor exploratory edits, temporary debugging changes, or work-in-progress changes do not need 
to be committed until they form part of a coherent completed change.

## Commit Message Format

All commits must use the Conventional Commits format in accordance with the below rules. 

Each commit message consists of a **header**, a **body** and a **footer**.  The header has a special 
format that includes a **type**, a **scope** and a **subject**:

```text
<type>(<scope>/<theme>): <subject>
<BLANK LINE>
<body>
<BLANK LINE>
<footer>
```

The **header** is mandatory and the **scope** of the header is optional. If providing a scope, the scope 
**theme** is also optional, but should be included if an appropriate theme is applicable.

Any line of the commit message cannot be longer than 100 characters! This allows the message to be easier
to read on GitHub as well as in various git tools.

The footer should contain a [closing reference to an issue](https://help.github.com/articles/closing-issues-via-commit-messages/) if any.

Examples:

```text
feat(web/setup): add user invitation flow
fix(packages/api): correct token refresh handling
refactor(web/auth): simplify role permission checks
chore(repo): update dependency lockfile
test(web): add coverage for login redirects
docs(release-notes): add release notes for v0.2.460
```

### Breaking changes
**Breaking Changes** must include an exclamation mark in the commit message, which will trigger the 
major version to be automatically bumped. Examples:

```text
fix(core/api)!: removed faulty `/status` api endpoint

**BREAKING CHANGE**: This change removes the `/status` api endpoint. Verify that you are not using this endpoint before upgrading!

Resolves #3
```

### Revert
If the commit reverts a previous commit, it should begin with `revert: `, followed by the header of the 
reverted commit. In the body it should say: `This reverts commit <hash>.`, where the hash is the SHA 
of the commit being reverted.

### Type
Must be one of the following:

* **build**: Changes that affect the build system or external dependencies (example scopes: husky, 
             docker, pnpm)
* **ci**: Changes to our CI configuration files and scripts (example scopes: biome, knip, sherif)
* **docs**: Documentation only changes
* **feat**: A new feature
* **fix**: A bug fix
* **perf**: A code change that improves performance
* **refactor**: A code change that neither fixes a bug nor adds a feature
* **style**: Changes that do not affect the meaning of the code (white-space, formatting, 
             missing semi-colons, etc)
* **test**: Adding missing tests or correcting existing tests
* **infra**: Commits that affect operational aspects like infrastructure (IaC), deployment scripts, 
             backups, monitoring, or recovery procedures
* **chore**: Commits that cover maintenance and routine tasks that do not change application 
             behaviour, add features, or fix bugs (initial commit, configuration and ignore files, 
             dependency and tooling updates, etc.)
* **release**: Commits which accompany application releases

#### When to use `chore` over something else
`chore` should be used for changes made to dependencies and tooling, configuration and ignore files, repo/project 
housekeeping, and breaking maintenance. A `chore` cannot be a change which touches production application 
code. If a commit does touch application code, but doesn't fix a bug or add a feature, you should 
use `refactor` instead of `chore`.

Other types are always preferred when a cleared label applies. For example changes to;

* **CI/CD pipelines** should use `ci` (eg. `ci: add GitHub actions workflow`).
* **Build and packaging** should use `build` (eg. `build: update Dockerfile`).
* **Formatting and linting only** should use `style` (eg. `style: lint and format code`).
* **Documentation** should use `docs` (eg. `docs: update quickstart instructions`).

Examples of when `chore` is applicable:

##### Dependencies & tooling
```text
chore: update dependencies
chore(deps): bump eslint to v9
```

##### Configuration & ignore files
```text
chore: update .gitignore
chore(config): add editorconfig rules
```

##### Repo & project housekeeping
```text
chore: remove unused temp files
chore: initialize repository
chore(repo): archive legacy scripts
```

##### Breaking maintenance
```text
chore!: drop support for Node 12 (when a routine/maintenance change breaks compatibility)
```

### Scope
Where a change only affects a particular app, package, service, or logical area, the commit message 
must include an appropriate scope. 

The scope should be the name of the app or package affected (as perceived by the person reading the changelog 
generated from commit messages). 

The following scopes are supported:

* **docker**
* **package/<package-name>** (eg. `packages/auth`, `packages/crypto`)
* **script** (top-level repo scripts)
* **web** (the `apps/web` app)
* **core** (the `apps/server` app)
* **release-notes**
* **major** - can only be used with scope `release` (eg. `release(major)`)

The following Stash application-functionality specific scope themes are also supported and should be used 
where the commit targets broad fixes, features, performance, functionality, and other changes to that 
specific area of the app:

* **app/accounts**
* **app/assets**
* **app/bills**
* **app/budget**
* **app/dashboard**
* **app/goals**
* **app/history**
* **app/income**
* **app/investments**
* **app/liabilities**
* **app/payees**
* **app/planning**
* **app/property**
* **app/rules**
* **app/settings**
* **app/auth**
* **app/super**
* **app/transactions**
* **app/vehicles**

#### Theme
The scope theme describes the overarching area/nature of the change that is being commited. Commits which 
target packages or a Stash-specific scope **cannot have a theme** as themes cannot contain slashes (`/`).

The following scope themes are supported:

* **animation**
* **layout**
* **ui**
* **forms**
* **style**
* **functionality**
* **logging**
* **services** - applies only to core (`apps/server`) services
* **setup** - applies only to Stash setup ui/tasks/etc.
* **diagnostics**
* **maintenance**
* **proxy**
* **startup**
* **api**
* **http**
* **localisation**
* **service-worker**
* **schemas**
* **hooks**
* **state**
* **utilities**
* **assets**
* **context**
* **common**

### Subject
The subject contains a succinct description of the change:

* use the imperative, present tense: "change" not "changed" nor "changes"
* don't capitalize the first letter
* no dot (.) at the end

### Body
Generally not required. 
Just as in the **subject**, use the imperative, present tense: "change" not "changed" nor "changes".
The body should include the motivation for the change and contrast this with previous behavior.

### Footer
The footer should contain any information about **Breaking Changes** and is also the place to
reference GitHub issues that this commit **Closes**.