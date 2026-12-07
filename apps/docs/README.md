# Stash documentation

This workspace uses Mintlify. Pages and `docs.json` live directly in `apps/docs`.

## Local development

Run `pnpm install` at the repository root, then `pnpm dev` in `apps/docs`.
Portless serves the preview at `https://docs.stash.localhost`. The development
launcher passes Portless's assigned port to Mintlify and prevents automatic
browser windows. Stop any previous Nextra server before starting the preview.

Run `pnpm test` to validate the site and check links. `pnpm build` runs Mintlify's
validation for the monorepo build; Mintlify hosts and builds the deployed site,
so this workspace does not produce a Next.js deployment artifact.

## Publishing

The Mintlify deployment is `stash-2e5aa636`. Onboarding connected it to
`mintlify-community/docs-stash-2e5aa636-d9628fbd`, rather than this monorepo.

In [Mintlify Git settings](https://app.mintlify.com/settings/project/git-settings),
connect `bradleyhodges/stash`, select the deployment branch, enable the monorepo
setting, and set the documentation directory to `/apps/docs`. The connector
currently exposes no operation for changing the repository connection.

## Editing

Add MDX files and include their extensionless paths in `docs.json` navigation.
Assets used by the hosted site must live here; the Stash logos in `images/`
come from `packages/design-system/branding/stash`.

Use the [page map](PLAN.md) to check which guide covers a workflow and the
[Stash documentation skill](../../.agents/skills/stash-documentation/SKILL.md)
for writing and verification. The old `/budget/item/priority` URL redirects to
`/features/budgeting/priorities`.

## CLI compatibility

The CLI is pinned to a version allowed by this repo's minimum release age policy.
Its image tools share a Sharp version through a scoped override to prevent a
Windows native-library conflict. The docs tests run `mint broken-links` against
a temporary site to verify that nested links resolve on the current platform.
Run the tests when upgrading Mintlify.

Optional keychain and telemetry install scripts are disabled. Local preview and
validation do not require Mintlify login; preview search requires login.
