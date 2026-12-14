import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isAlphaRelease } from "../../packages/shared/src/release-version.ts";
import { readReleaseNotes } from "./notes.mjs";

export const STASH_IMAGE = "ghcr.io/bradleyhodges/stash";

/** Build the image with the same revision and notes that the release tag will reference. */
export const publishReleaseImage = ({ cwd, nextRelease, logger }, docker) => {
    const { version, gitTag } = nextRelease;
    const manifest = JSON.parse(
        readFileSync(join(cwd, "package.json"), "utf8"),
    );

    if (manifest.version !== version)
        throw new Error(`Expected release version ${version} in package.json.`);

    const git = (...args) =>
        execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
    const buildDate = new Date().toISOString().slice(0, 10);
    const { file, path } = readReleaseNotes(gitTag, cwd);
    const { $schema, version: baseVersion, published, ...content } = file;

    // Next.js embeds the catalogue at build time. Keep this commit local to the
    // runner until both image tags are live, preserving the date on retries
    if (!published) {
        const notes = {
            $schema,
            version: baseVersion,
            published: true,
            date: buildDate,
            ...content,
        };
        writeFileSync(join(cwd, path), `${JSON.stringify(notes, null, 4)}\n`);
        git(
            "commit",
            "--only",
            "-m",
            `release(release-notes): publish ${gitTag} [skip ci]`,
            "--",
            path,
        );
    }

    const gitHead = git("rev-parse", "HEAD");

    // Publish pre-1.0 images on the alpha channel so latest tracks stable releases
    const alpha = isAlphaRelease(version);
    const versionedImage = `${STASH_IMAGE}:${gitTag}`;
    const channelImage = `${STASH_IMAGE}:${alpha ? "alpha" : "latest"}`;

    logger.log(`Building ${versionedImage} from ${gitHead}`);
    docker(
        "build",
        "--build-arg",
        "STASH_RELEASE_MAPS=1",
        "--secret",
        "id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN",
        "--secret",
        "id=STASH_SENTRY_APP_DSN,env=STASH_SENTRY_APP_DSN",
        "--secret",
        "id=STASH_SENTRY_CORE_DSN,env=STASH_SENTRY_CORE_DSN",
        "--build-arg",
        `APP_VERSION=${version}`,
        "--build-arg",
        `APP_TAG=${alpha ? "alpha" : "stable"}`,
        "--build-arg",
        `APP_COMMIT=${gitHead}`,
        "--build-arg",
        `APP_BUILD_DATE=${buildDate}`,
        "--tag",
        versionedImage,
        "--tag",
        channelImage,
        ".",
    );

    docker("push", versionedImage);
    docker("push", channelImage);

    // semantic-release reads HEAD again after prepare and tags the published commit
    if (!published) git("push", "origin", "HEAD:refs/heads/stable");
};

/** Run the official release build in the workflow checkout. */
export const prepare = (_config, context) =>
    publishReleaseImage(context, (...args) =>
        execFileSync("docker", args, { cwd: context.cwd, stdio: "inherit" }),
    );
