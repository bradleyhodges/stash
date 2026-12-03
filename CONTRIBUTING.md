# Contributing to Stash

Thanks for taking an interest in Stash. I'm a little fussy about contributions, so it's worth giving this a read before you get stuck in.

I maintain Stash in my spare time. I'd much rather spend ten minutes talking through an idea with you than have you spend your weekend writing it, me spend mine reviewing it, and the two of us work out on Monday that we had entirely different things in mind. Most of the rules below are there to save us both the bother.

A "maintainer" is anyone with write access to this repo. You'll find us in [CODEOWNERS](https://github.com/bradleyhodges/stash/blob/stable/.github/CODEOWNERS).

## Talk to Us First

If you think you've found a security issue, please keep it private and follow the [security policy](https://github.com/bradleyhodges/stash/blob/develop/SECURITY.md).

For everything else, have a look on GitHub before you write any code. If someone's already brought it up, jump in on that thread.

- **Found a bug?** Fill in a [bug report](https://github.com/bradleyhodges/stash/issues/new?template=bug-report.yml). If you know how to fix it, by all means say so.
- **Have something else in mind?** Start a [Discussion](https://github.com/bradleyhodges/stash/discussions). There's a [feature requests](https://github.com/bradleyhodges/stash/discussions/categories/feature-requests) category if that's what you're after.

Please run refactors, dependency changes, migrations, background jobs, settings and UI changes past us too. Happy to chat on [Discord](https://discord.gg/uuqfJCVfzq). We still need a thread on GitHub to record what we've agreed to.

Say you've got a bill due on the 31st of every month. When should Stash show it in February? And, having settled on a date for February, what happens in March? The fix might well be one line. It's worth having the conversation.

I'll close a PR we haven't agreed to beforehand, however small it is and however well it works on your install.

**Documentation-only PRs are the exception.** If I've spelt something wrong or made a mess of explaining how something works, feel free to fix it and open a PR directly. You'll still need to be vouched for.

## Getting to Yes

The `planned` label is for the change. Vouching is for your account. Even if you've had a dozen PRs merged, you still need `planned` for the next one (docs excepted).

1. **Open or join the issue or discussion.** If you'd like to write the code, say so. You're also quite welcome to report a bug and leave it at that.
2. **Wait for a maintainer to add `planned`.** That's your go-ahead. If I've said "yep, sounds good" and wandered off without adding the label, give me a nudge.
3. **Get vouched for.** We use [Vouch](https://github.com/mitchellh/vouch). A maintainer can vouch for you by commenting `!vouch`. If [the list](https://github.com/bradleyhodges/stash/blob/stable/.github/VOUCHED.td) already shows you as vouched, skip this step. You only need to be vouched for once, and you can open issues and discussions without it.
4. **Open your PR against `develop`.** Fill in the template and link the agreed change. Once the checks pass, a maintainer will review it.

If your PR closes about three seconds after you open it, have a look at the comment. PRs from unvouched accounts close automatically. Nobody's read your code yet. Once you're vouched for, just reopen it.

Keen to help and looking for something to work on? Open a [vouch request](https://github.com/bradleyhodges/stash/discussions/categories/vouch-requests) in your own words and I'll point you in the right direction. You can ask there too if you're only here to fix the docs and need someone to vouch for you.

Give me a few days to get back to you. If it's been a week, a reminder on the thread is welcome.

## Project Structure

Stash uses pnpm workspaces and Turborepo. These are the bits you're most likely to end up in.

```text
apps/
  web/             # Next.js app, including the UI and API routes
  server/          # Core service, setup, backups and scheduled jobs
  docs/            # The docs at docs.usestash.net
packages/
  auth/            # Sign-in and sessions
  database/        # PostgreSQL schema, migrations and queries
  design-system/   # Shared UI components, hooks and styles
  notifications/   # Notification preferences, scheduling and delivery
  redbark/         # Redbark API client
  shared/          # Types, Zod schemas, identifiers and constants
  txn-merchant/    # Merchant catalogue, matching rules and icons
docker/            # Container startup and process supervision
scripts/           # Build, release and development tooling
```

The other docs directory, `docs/`, is for people working on Stash itself.

## Development Setup

Start a branch off `develop` in your fork. We do the day-to-day work there and ship releases from `stable`.

Use Node.js 24 and the version of pnpm pinned in [package.json](https://github.com/bradleyhodges/stash/blob/develop/package.json). You'll also want a separate PostgreSQL database. Stash runs migrations on startup, so please don't point your checkout at the database you use to manage your finances.

Put your development settings in `apps/server/.env.local`. Set `DATABASE_URL` to your local PostgreSQL connection string and generate a separate value for each of `STASH_ENCRYPTION_KEY` and `AUTH_SECRET` (`openssl rand -hex 32` twice will do).

Run both commands from the root of the repo.

```bash
pnpm install
pnpm dev
```

That starts both the core service and the web app. Open the address printed next to `Stash development` and work through setup on your first run.

## Pull Requests

Here's what I look for in a PR.

- Fill in the [PR template](https://github.com/bradleyhodges/stash/blob/develop/.github/pull_request_template.md) and link the issue or discussion labelled `planned` (unless it's docs only).
- Stick to what we discussed. If you pick up an unrelated fix along the way, I'll ask you to split it out.
- Explain any new dependencies. If you've changed the database schema, include the migration.
- Add tests for new behaviour. For a bug fix, include a regression test or say why one isn't practical. Tell me what you tried by hand, too.
- Include screenshots for UI changes. Seeing the before and after helps.
- **Check what you're making public.** Use made-up accounts and transactions. Go through your screenshots, logs and test data for names, account numbers, balances, keys and anything else you'd rather keep to yourself.
- Review your diff, run `pnpm format:check`, `pnpm typecheck` and the relevant tests, and make sure CI passes.

### Commit Messages

Stash uses Conventional Commits. The release tooling reads them, as does anyone trying to work out whether an update fixes the thing that's been annoying them for the last fortnight.

These are handy.

- `fix(app/budget): keep the original due day after a short month`
- `feat(app/transactions): allow filtering by payee`

These are less so.

- `fix(app/budget): fix dates`
- `feat: implement requested changes`

Use a scope if the change belongs to a particular part of Stash. For a breaking change, put an `!` before the colon and explain what people will need to do when they upgrade. The [commit rules](https://github.com/bradleyhodges/stash/blob/develop/docs/agents/COMMIT_RULES.md) cover the finer points.

## On AI-Assisted Code

I'm quite happy for you to use AI. There are a few conditions.

**You need to write the code.** Getting help with specific bits is fine. You need to know the language you're working in and be able to explain and change any part of your PR. If you can't do that during review, I'll close it. The same goes if you diagnosed the bug and had a tool write the implementation for you, even if you disclosed it, read every line and tested the lot yourself.

**Tell me where you had help.** There's a box in the PR template for significant AI use. I don't need an account of every tab completion. If a tool did a fair chunk of the work, tick the box and tell me which chunk. *"I wrote the recurrence changes. Claude helped with the Zod schema and suggested a couple of leap year cases for the tests"* is plenty. *"AI assisted"* leaves me none the wiser.

**Answer review comments yourself.** Pasting a generated reply ends the review. If you've used a tool to translate your own reply, just mention it. That's fine.

**Keep your local setup local.** Check `git status` before you push. Stash already tracks some editor settings and agent instructions, including `AGENTS.md`. Leave your personal additions, chat histories and tool configuration out of the PR.

If I ask what happens to that bill in March, I'd quite like the person who wrote the fix to be able to tell me.

## Autonomous Agents and Generated Submissions

I'll close issues and PRs that appear to have been submitted by an autonomous agent. Automated comments may be marked as spam. Submitting the output yourself when you can't explain it gets the same treatment, as does skipping or replacing the issue or PR template.

For bug reports, fill in the form and attach the relevant logs with anything sensitive removed. Screenshots will do for purely visual issues. If you've got a theory, I'm happy to hear it. If you haven't, that's fine too. *"I changed the amount on my fortnightly rent, hit save, refreshed the page and the old amount was back"* gives me somewhere to start. A page of generated guesses about the database doesn't.

**If you break any of the rules on AI or generated submissions**, the first time I'll close the submission and point you here. The second time, a maintainer will comment `!denounce`. From then on, new issues and PRs from that account close automatically.

Maintainers can also close any issue, discussion or PR at their discretion, without giving a reason.

## Testing

Run the tests for the parts of Stash you've touched. Here are a few you can run from the repo root.

```bash
pnpm --filter web test                         # Web app, including component tests
pnpm --filter server test                      # Core service
pnpm --filter @repo/shared test                # Shared types and schemas
pnpm --filter @repo/database test:migrations   # PostgreSQL migrations
pnpm --filter server test:jobs:integration     # Scheduled jobs against PostgreSQL
pnpm --filter docs test                        # Documentation paths, validation and links
```

The migration and job integration tests read `packages/database/.env`. Set `DATABASE_URL` there to a disposable test database. The migration tests also need a database role that can create databases. There are more specific tests listed in each workspace's `package.json`.

For bug fixes, try running your new test against the old code. It's worth checking that it fails for the reason you think it does.

## Code Style

The [TypeScript conventions](https://github.com/bradleyhodges/stash/blob/develop/docs/agents/CODE_STYLE.md) go into a fair bit of detail. Here are the ones that come up most often.

- Indent with four spaces. Leave a blank line between distinct bits of work.
- Prefer arrow functions assigned to `const` and early returns where they save nesting.
- Use JSDoc for substantive functions. If there's a peculiar bit of rounding to keep two totals in agreement, leave a comment explaining why.
- Check `packages/design-system/` before writing another component. Avoid the legacy ones for new work as I'll be removing them completely in time.

Run `pnpm format` and `pnpm lint` before committing. Linting covers Tailwind, Biome and Knip. Both commands can change files, so give your diff another look afterwards.

## Questions

Ask in [Discussions](https://github.com/bradleyhodges/stash/discussions) or come and say hello on [Discord](https://discord.gg/uuqfJCVfzq). If you're wondering whether something's worth bringing up, it is.
