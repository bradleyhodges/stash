# Releasing Stash

`stable` is the release branch. Active development occurs on `develop`.
Merge features there and promote to `stable` when ready to ship. Use a merge
that preserves the Conventional Commit history between the two branches. Once
a release is complete, merge `stable` back into `develop` to pick up the
release version, changelog and tag history.

1. In GitHub Actions, run **Publish Stash release** on `stable` with **Preview the next
   version and release notes** enabled. Review the proposed version, then add
   and register its approved JSON notes in the `release-notes/` catalogue.
   Include any pending entries from `docs/unreleased.json` following the
   [post-release procedure](./RELEASE_NOTES.md#after-publication).
   Set `published` to `false` and omit `date`. Run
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
package. Later automated version and release note commits also need write
access to `stable`.

The runner sets `published` to `true` and adds the UTC build date in a local
commit so the image includes the published notes. Only after both image pushes
succeed does it push that commit to `stable` and tag it. If the build or an
image push fails, the notes on `stable` remain a draft. Dispatch again from
the current `stable` head. A retry after the notes reached `stable` preserves
their original date. Direct tag releases require already published notes.

If GitHub Release creation fails after the Git tag has been pushed, rerun the
failed jobs on the same workflow run. To recover manually, render the notes for
the existing tag with `.github/scripts/render-release-notes.mjs` and attach
their JSON source. Mark `0.x.y` releases as prereleases.

For local builds, use `pnpm build`. Use `pnpm release --dry-run` with Node.js
26.13 or later to preview the version and notes. After the first release, the
local preview uses semantic-release and may need GitHub credentials.

## Sentry reporting and source maps

Before publishing, configure these GitHub Actions secrets for the Stash repository.
The publish step fails if any are missing. Previews and ordinary Docker builds
do not use them.

| Actions secret | Value in the `stashlabs` Sentry organisation |
| --- | --- |
| `STASH_SENTRY_APP_DSN` | Public DSN for `stash-app` (Next.js server and browser). |
| `STASH_SENTRY_CORE_DSN` | Public DSN for `stash-core` (core service). |
| `SENTRY_AUTH_TOKEN` | Organisation token with `org:ci` access to upload source maps for both projects. |

BuildKit mounts the upload token for the source-map step only. The builder injects
debug IDs and uploads the matching JavaScript and maps under `stash-app@<git-sha>`
and `stash-core@<git-sha>`. It then removes browser maps before copying the static
assets into the image. An upload failure stops publication. Check the project and
token permissions, then retry the release from `stable`.

The final image contains the two public ingestion keys, the revision and a digest
of the packaged application JavaScript. The supervisor checks the revision and
digest at startup. A missing manifest or a changed bundle disables delivery.
Anyone with the image can copy its DSNs, so the check prevents accidental
reporting from custom builds and cannot authenticate individual installations.
Keep the upload token out of runtime settings, build arguments and local dotenv files.

For local development, put only the two DSN variables in the ignored
`apps/server/.env.local` and restart `pnpm dev`. The development supervisor
starts both services. Filter for the `development` environment in Sentry.
Production samples 5% of eligible traces and selects 10% of profiling sessions
for trace-linked CPU profiles. Development samples both at 100%. Both environments
honour the independent issue reporting and telemetry preferences. See
[instance diagnostics](../../apps/docs/operations/instance-settings.mdx#diagnostics).
