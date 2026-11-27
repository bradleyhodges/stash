import fs from "node:fs/promises";
import path from "node:path";
import chalk from "chalk";
import ora from "ora";
import { runCommand } from "../index.mjs";
import { publishGitHubRelease } from "./github.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const RELEASE_NOTES_DIR = path.join(REPO_ROOT, "release-notes");
const PACKAGE_JSON_PATH = path.join(REPO_ROOT, "package.json");

// Check to see if a corresponding release note exists for the version
const version = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, "utf8")).version;
const releaseNotePath = path.join(RELEASE_NOTES_DIR, `${version}.md`);
if (!fs.existsSync(releaseNotePath)) {
    console.error(
        chalk.red(
            `${chalk.bold(`❌ Release note not found for version ${version}!`)} You must create a release note for this version before publishing.`,
        ),
    );
    process.exit(1);
}

// Start the spinner
const dockerSpinner = ora("Publishing Docker image...").start();

// Publish the docker image
await runCommand("docker", ["push", "ghcr.io/bradleyhodges/stash:latest"]);
dockerSpinner.succeed(chalk.green(` Docker image published successfully!`));

// Publish the GitHub release
const githubSpinner = ora("Publishing GitHub release...").start();
const { url, alreadyPublished } = publishGitHubRelease({
    commit: releaseCommit,
});
if (alreadyPublished) {
    githubSpinner.warn(
        chalk.yellow(` GitHub release already published! ${chalk.white(url)}`),
    );
    process.exit(0);
}
githubSpinner.succeed(
    chalk.green(` GitHub release published successfully! ${chalk.white(url)}`),
);
