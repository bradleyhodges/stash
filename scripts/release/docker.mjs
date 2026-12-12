import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { isAlphaRelease } from "../../packages/shared/src/release-version.ts";

export const STASH_IMAGE = "ghcr.io/bradleyhodges/stash";

/** Build and ship the image from the prepared release commit before GitHub announces it. */
export const prepare = (_config, { cwd, nextRelease, logger }) => {
    const { version, gitHead, gitTag } = nextRelease;
    const manifest = JSON.parse(
        readFileSync(join(cwd, "package.json"), "utf8"),
    );

    if (manifest.version !== version)
        throw new Error(`Expected release version ${version} in package.json.`);

    // Publish pre-1.0 images on the alpha channel so latest tracks stable releases
    const alpha = isAlphaRelease(version);
    const versionedImage = `${STASH_IMAGE}:${gitTag}`;
    const channelImage = `${STASH_IMAGE}:${alpha ? "alpha" : "latest"}`;
    const buildDate = new Date().toISOString().slice(0, 10);
    const docker = (...args) =>
        execFileSync("docker", args, { cwd, stdio: "inherit" });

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
};
