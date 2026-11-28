import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const STASH_IMAGE = "ghcr.io/bradleyhodges/stash";

/** Build and ship the image from the prepared release commit before GitHub announces it. */
export const prepare = (_config, { cwd, nextRelease, logger }) => {
    const { version, gitHead, gitTag } = nextRelease;
    const manifest = JSON.parse(
        readFileSync(join(cwd, "package.json"), "utf8"),
    );

    if (manifest.version !== version)
        throw new Error(`Expected release version ${version} in package.json.`);

    const versionedImage = `${STASH_IMAGE}:${gitTag}`;
    const latestImage = `${STASH_IMAGE}:latest`;
    const buildDate = new Date().toISOString().slice(0, 10);
    const docker = (...args) =>
        execFileSync("docker", args, { cwd, stdio: "inherit" });

    logger.log(`Building ${versionedImage} from ${gitHead}`);
    docker(
        "build",
        "--build-arg",
        `APP_VERSION=${version}`,
        "--build-arg",
        "APP_TAG=stable",
        "--build-arg",
        `APP_COMMIT=${gitHead}`,
        "--build-arg",
        `APP_BUILD_DATE=${buildDate}`,
        "--tag",
        versionedImage,
        "--tag",
        latestImage,
        ".",
    );

    docker("push", versionedImage);
    docker("push", latestImage);
};
