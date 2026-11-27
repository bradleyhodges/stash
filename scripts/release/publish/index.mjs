import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import chalk from "chalk";
import { IMAGE, runCommand } from "../index.mjs";
import { publishGitHubRelease } from "./github.mjs";

const cwd = fileURLToPath(new URL("../../../", import.meta.url));

/** Publish the local image, then generate GitHub's release notes for the commit recorded in that image. */
const main = async () => {
    // A standalone publish can run after HEAD has moved. Use the image's OCI revision.
    const revision = execFileSync(
        "docker",
        [
            "image",
            "inspect",
            "--format",
            '{{index .Config.Labels "org.opencontainers.image.revision"}}',
            IMAGE,
        ],
        { cwd, encoding: "utf8" },
    ).trim();
    if (!/^[a-f\d]{7,64}$/i.test(revision))
        throw new Error(
            `${IMAGE} has no valid build revision. Run pnpm release:build to rebuild it.`,
        );
    const commit = execFileSync(
        "git",
        ["rev-parse", "--verify", "--end-of-options", `${revision}^{commit}`],
        { cwd, encoding: "utf8" },
    ).trim();
    const { version } = JSON.parse(
        execFileSync("git", ["show", `${commit}:package.json`], {
            cwd,
            encoding: "utf8",
        }),
    );
    const note = path.join("release-notes", `${version}.md`);
    if (!existsSync(path.join(cwd, note)))
        throw new Error(
            `Release notes are missing for v${version}. Create ${note} before publishing.`,
        );

    // Docker owns the terminal while it streams push progress.
    console.log(
        chalk.bold.yellow("\nPublishing Docker image"),
        chalk.bold.cyanBright(IMAGE),
    );
    await runCommand("docker", ["push", IMAGE]);
    console.log(chalk.green("✓ Docker image published"));

    console.log(
        chalk.bold.yellow("\nPublishing GitHub release"),
        chalk.dim(commit.slice(0, 8)),
    );
    const { url, alreadyPublished, tag } = publishGitHubRelease({
        commit,
        cwd,
    });
    console.log(
        chalk.green(
            alreadyPublished
                ? "✓ GitHub release already published"
                : "✓ GitHub release published",
        ),
        chalk.bold.cyanBright(tag),
        chalk.dim(url),
    );
};

try {
    await main();
} catch (error) {
    console.error(
        chalk.bold.red("\nPublication failed"),
        error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
}
