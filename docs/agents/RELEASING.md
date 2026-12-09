# Releasing Stash

`stable` is the release branch. Active development occurs on `develop`.
Merge features there and promote to `stable` when ready to ship. Use a merge
that preserves the Conventional Commit history between the two branches. Once
a release is complete, merge `stable` back into `develop` to pick up the
release version, changelog and tag history.

1. In GitHub Actions, run **Publish Stash release** on `stable` with **Preview the next
   version and release notes** enabled. Review the proposed version, then add
   and register its approved JSON notes in the `release-notes/` catalogue. Run
   the preview again to review the rendered notes before publishing.
2. When ready to ship, dispatch the same workflow on `stable` with preview
   disabled. After lint, type checks, and release-note validation, it builds
   the image from the release commit and pushes the
   `vX.Y.Z` image tag to `ghcr.io/bradleyhodges/stash`, then publishes the
   matching Git tag and GitHub Release with the rendered notes and their JSON source.

The first release is `v0.8.2`. When the branch has no previous `vX.Y.Z` tag,
the workflow builds and tags the reviewed `stable` commit. The pull request
must include the root package version and the rendered notes in `CHANGELOG.md`.
All `0.x.y` releases are alpha builds
and are marked as prereleases on GitHub. Their images update the `alpha` tag.
Stable releases from `1.0.0` onwards update `latest` and sync the supported
versions in `SECURITY.md`.

Pushing a version tag directly first verifies that its commit is in `stable`
history. It then runs lint, type checks, and release-note validation before
creating or updating its GitHub Release. Use the `stable`
dispatch for a release that also builds and ships the GHCR image.

After the first release, semantic-release calculates the next version from
the previous tag and commit history and commits the updated version and
changelog before building. `fix` and `perf` generate patch releases,
`feat` generates minor releases, and `!` or a `BREAKING CHANGE` footer
generates a major release.

The workflow token needs write access to release tags and the Stash GHCR
package. Later automated version commits also need write access to `stable`.
If the Docker build or push fails, dispatch the workflow again from the current `stable`. If
GitHub Release creation fails after the Git tag has been pushed, rerun the
failed jobs on the same workflow run. To recover manually, render the notes for
the existing tag with `.github/scripts/render-release-notes.mjs` and attach
their JSON source. Mark `0.x.y` releases as prereleases.

For local builds, use `pnpm build`. Use `pnpm release --dry-run` with Node.js
26.13 or later to preview the version and notes. After the first release, the
local preview uses semantic-release and may need GitHub credentials.
