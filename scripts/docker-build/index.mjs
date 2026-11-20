import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import dayjs from "dayjs";
import ora from "ora";
import promptSync from "prompt-sync";

const prompt = promptSync();

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const DOCKERFILE_PATH = path.join(REPO_ROOT, "Dockerfile");
const DOCKERFILE_FIXTURE_PATH = path.join(
    REPO_ROOT,
    "docker",
    "fixtures",
    "Dockerfile",
);

/**
 * Executes a process and streams its output to the terminal.
 *
 * @param {string} command - The executable to run.
 * @param {string[]} args - The executable arguments.
 * @returns {Promise<void>}
 */
async function runCommand(command, args) {
    await new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            cwd: REPO_ROOT,
            stdio: "inherit",
            shell: process.platform === "win32",
        });

        child.once("error", reject);

        child.once("close", (code, signal) => {
            if (code === 0) {
                resolve();
                return;
            }

            reject(
                new Error(
                    `${command} failed (${signal ? `signal ${signal}` : `exit code ${code}`}).`,
                ),
            );
        });
    });
}

/**
 * Applies Dockerfile argument replacements.
 *
 * @param {string} content - The original Dockerfile contents.
 * @param {Record<string, string>} values - The build arguments.
 * @returns {string} The updated Dockerfile.
 */
function updateDockerfile(content, values) {
    return Object.entries(values).reduce((result, [key, value]) => {
        const pattern = new RegExp(`^ARG ${key}(?:=.*)?$`, "gm");

        if (!pattern.test(result)) {
            throw new Error(`Missing Dockerfile argument: ${key}`);
        }

        return result.replace(pattern, () => `ARG ${key}=${value}`);
    }, content);
}

/**
 * Collects build information, generates the Dockerfile,
 * and builds the Docker image.
 *
 * @returns {Promise<void>}
 */
async function main() {
    const packageJson = JSON.parse(
        await fs.readFile(path.join(REPO_ROOT, "package.json"), "utf8"),
    );

    const lastCommitId = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: REPO_ROOT,
        encoding: "utf8",
    }).trim();

    // Collect build metadata.
    const appVersion = prompt("Application version: ", packageJson.version);

    const appTag = prompt("Release tag: ", `v${appVersion}`);

    const appCommit = prompt("Latest commit ID: ", lastCommitId);

    const appBuildDate = prompt("Build date: ", dayjs().format("YYYY-MM-DD"));

    // Resolve the pnpm version.
    const pnpmVersion =
        packageJson.pnpm ??
        packageJson.packageManager?.match(/^pnpm@(\d+\.\d+\.\d+)/)?.[1];

    if (!pnpmVersion) {
        throw new Error(
            "Unable to determine the pnpm version from package.json.",
        );
    }

    const spinner = ora("Updating Dockerfile...").start();

    try {
        // Read the original Dockerfile fixture.
        const fixture = await fs.readFile(DOCKERFILE_FIXTURE_PATH, "utf8");

        // Prepare build arguments.
        const replacements = {
            PNPM_VERSION: pnpmVersion,
            APP_VERSION: appVersion,
            APP_TAG: appTag,
            APP_COMMIT: appCommit,
            APP_BUILD_DATE: appBuildDate,
            CACHE_BUST: String(dayjs().unix()),
        };

        // Generate the Dockerfile.
        const updatedDockerfile = updateDockerfile(fixture, replacements);

        // Write the generated Dockerfile.
        await fs.writeFile(DOCKERFILE_PATH, updatedDockerfile, "utf8");

        spinner.succeed("Dockerfile updated successfully.");

        // Build the Docker image.
        console.log("\nBuilding Docker image...\n");

        await runCommand("docker", [
            "build",
            "--tag",
            "ghcr.io/bradleyhodges/stash:latest",
            ".",
        ]);

        console.log(
            "\nImage built successfully! Push using `docker push ghcr.io/bradleyhodges/stash:latest`.",
        );
    } catch (error) {
        if (spinner.isSpinning) {
            spinner.fail("Docker build preparation failed.");
        }

        throw error;
    }
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
    try {
        await main();
    } catch (error) {
        console.error(
            "\nBuild failed:",
            error instanceof Error ? error.message : error,
        );

        process.exitCode = 1;
    }
}
