# Releasing Stash

`stable` is the stable release branch. Active development occurs on `develop`.
Merge features there and promote to `stable` when ready to ship. Use a merge
that preserves the Conventional Commit history between the two branches. Once
a release is complete, merge `stable` back into `develop` to pick up the
release version, changelog and tag history.

1. In GitHub Actions, run **Release Stash** on `stable` with **Preview the next
   version and release notes** enabled. Review the proposed version, then add
   and register its approved JSON notes in the `release-notes/` catalogue. Run
   the preview again to review the rendered notes before publishing.
2. When ready to ship, dispatch the same workflow on `stable` with preview
   disabled. After lint, type checks, and release-note validation, it updates
   the root version and prepends the rendered notes to `CHANGELOG.md` in the
   release commit. It then builds the image from that commit, pushes the
   `vX.Y.Z` and `latest` image tags to GHCR, and publishes the matching Git tag
   and GitHub Release with the rendered notes and their JSON source.

Pushing a version tag directly first verifies that its commit is in `stable`
history. It then runs lint, type checks, and release-note validation before
creating or updating its GitHub Release. Use the `stable`
dispatch for a release that also builds and ships the GHCR image.

`fix` and `perf` generate patch releases, `feat` generates minor releases, and
`!` or a `BREAKING CHANGE` footer generates a major release. Without a previous
`vX.Y.Z` tag, semantic-release starts at `v1.0.0`. To continue a previously
shipped version, tag its exact source commit before the first run.

The workflow token needs write access to `stable`, release tags and the
existing Stash GHCR package. If the Docker build or push fails after the
version commit, dispatch the workflow again from the current `stable`. If
GitHub Release creation fails after the Git tag has been pushed, render the
notes for that tag with `.github/scripts/render-release-notes.mjs` and create
the release for the existing tag with those notes and their JSON source.

For local builds, use `pnpm build`. `pnpm release --dry-run` previews the
version and notes locally with Node.js 26.13 or later and GitHub credentials.
