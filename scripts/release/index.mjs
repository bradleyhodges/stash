import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
    createPrompt,
    ExitPromptError,
    useKeypress,
    useState,
} from "@inquirer/core";
import input from "@inquirer/input";
import chalk from "chalk";
import dayjs from "dayjs";
import ora from "ora";
import semver from "semver";
import { runBuild } from "./build-output.mjs";
import { STASH_IMAGE } from "./docker.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const DOCKERFILE_PATH = path.join(REPO_ROOT, "Dockerfile");
const DOCKERFILE_FIXTURE_PATH = path.join(
    REPO_ROOT,
    "docker",
    "fixtures",
    "Dockerfile",
);

/** Return a single Git value from the checkout that supplies the Docker build context. */
const readGit = (cwd, ...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

/** Validate a build version before using it in a Dockerfile ARG. */
const isVersion = (value) =>
    typeof value === "string" &&
    value === value.trim() &&
    semver.valid(value) !== null;

/** Determine the default release channel using SemVer precedence, including prereleases. */
const releaseTag = (branch, version) => {
    if (!isVersion(version))
        throw new Error(
            `Invalid application version: ${JSON.stringify(version)}.`,
        );

    if (semver.lt(version, "1.0.0")) return "alpha";
    if (branch === "stable") return "stable";
    if (branch === "preview") return "preview";
    if (branch === "develop") return "beta";

    return "alpha";
};

/** Read local build metadata from the current checkout. */
const readBuildMetadata = async (cwd = REPO_ROOT) => {
    const file = path.join(cwd, "package.json");
    const source = await fs.readFile(file, "utf8");
    const manifest = JSON.parse(source.replace(/^\uFEFF/, ""));
    if (!isVersion(manifest.version))
        throw new Error(
            `Invalid package.json version: ${JSON.stringify(manifest.version)}`,
        );

    const { version } = manifest;
    const branch = readGit(cwd, "branch", "--show-current");
    const tag = releaseTag(branch, version);
    const pnpmVersion =
        manifest.pnpm ??
        manifest.packageManager?.match(/^pnpm@(\d+\.\d+\.\d+)/)?.[1];
    if (!pnpmVersion)
        throw new Error(
            "Unable to determine the pnpm version from package.json.",
        );

    const head = readGit(cwd, "rev-parse", "--verify", "HEAD");
    return { version, branch, tag, commit: head.slice(0, 8), pnpmVersion };
};

/** Require a literal Y or N keystroke before generating the Dockerfile. */
const chooseDefaults = createPrompt(({ message }, done) => {
    const [answer, setAnswer] = useState("");

    useKeypress((key) => {
        if (!/^[yn]$/i.test(key.sequence)) return;

        const useDefaults = key.sequence.toLowerCase() === "y";
        setAnswer(useDefaults ? "Use defaults" : "Edit values");
        done(useDefaults);
    });

    if (answer) return `${message} ${chalk.bold.cyanBright(answer)}`;
    return [
        chalk.bold.yellow(message),
        `  ${chalk.bold.cyanBright("[Y]")} Use defaults    ${chalk.bold.cyanBright("[N]")} Edit values`,
        chalk.dim("Press Y or N to continue."),
    ].join("\n");
});

/** Use the release menu's colours for editable values, validation and confirmed answers. */
const editField = (options) =>
    input({
        ...options,
        prefill: "editable",
        theme: {
            prefix: {
                idle: chalk.bold.cyanBright(">"),
                done: chalk.green("✓"),
            },
            style: {
                message: (text) => chalk.bold.yellow(text),
                answer: (text) => chalk.bold.cyanBright(text),
            },
        },
    });

/** Collect build metadata, offering editable defaults only when requested. */
const collectMetadata = async ({ version, branch, tag, commit }) => {
    const date = dayjs().format("YYYY-MM-DD");

    console.log(
        [
            `\n${chalk.bold.yellow("Docker build defaults")}  ${chalk.dim(branch || "detached HEAD")}`,
            "",
            ...Object.entries({
                "App version": version,
                "App tag": tag,
                "Latest commit": commit,
                "Build date": date,
            }).map(
                ([label, value]) =>
                    `  ${chalk.dim(label.padEnd(14))}${chalk.bold.cyanBright(value)}`,
            ),
            "",
        ].join("\n"),
    );

    if (await chooseDefaults({ message: "Use these values?" }))
        return { version, tag, commit, date };

    console.log(chalk.dim("Edit each value, or press Enter to keep it."));
    const editedVersion = await editField({
        message: "App version",
        default: version,
        validate: (value) =>
            isVersion(value) || "Enter a valid semantic version.",
    });

    // Editing the version can cross the 1.0.0 threshold and change the suggested tag.
    const editedTag = await editField({
        message: "App tag",
        default: releaseTag(branch, editedVersion),
        validate: (value) =>
            /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$/.test(value) ||
            "Enter a valid release tag.",
    });
    const editedCommit = await editField({
        message: "Latest commit",
        default: commit,
        validate: (value) =>
            /^[a-f\d]{7,64}$/i.test(value) ||
            "Enter a Git commit ID using 7 to 64 hexadecimal characters.",
    });
    const editedDate = await editField({
        message: "Build date",
        default: date,
        validate: (value) =>
            (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
                dayjs(value).format("YYYY-MM-DD") === value) ||
            "Enter a calendar date in YYYY-MM-DD format.",
    });

    return {
        version: editedVersion,
        tag: editedTag,
        commit: editedCommit.toLowerCase(),
        date: editedDate,
    };
};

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
    const release = await readBuildMetadata();
    const { version, tag, commit, date } = await collectMetadata(release);

    const spinner = ora({
        text: chalk.bold.yellow("Preparing Dockerfile"),
        color: "cyan",
    }).start();

    try {
        // Read the original Dockerfile fixture.
        const fixture = await fs.readFile(DOCKERFILE_FIXTURE_PATH, "utf8");

        // Prepare build arguments.
        const replacements = {
            PNPM_VERSION: release.pnpmVersion,
            APP_VERSION: version,
            APP_TAG: tag,
            APP_COMMIT: commit,
            APP_BUILD_DATE: date,
            CACHE_BUST: String(dayjs().unix()),
        };

        // Generate the Dockerfile.
        const updatedDockerfile = updateDockerfile(fixture, replacements);

        // Write the generated Dockerfile.
        await fs.writeFile(DOCKERFILE_PATH, updatedDockerfile, "utf8");

        spinner.succeed(
            `Dockerfile ready  ${chalk.bold.cyanBright(`v${version} · ${tag}`)}  ${chalk.dim(commit)}`,
        );
    } catch (error) {
        spinner.fail(chalk.red("Could not prepare Dockerfile"));
        throw error;
    }

    const image = `${STASH_IMAGE}:latest`;
    const duration = await runBuild("docker", ["build", "--tag", image, "."], {
        cwd: REPO_ROOT,
    });
    ora().succeed(
        `${chalk.green("Image built")}  ${chalk.bold.cyanBright(image)}  ${chalk.dim(duration)}`,
    );
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
    try {
        await main();
    } catch (error) {
        if (error instanceof ExitPromptError) {
            console.error(chalk.yellow("\nRelease build cancelled."));
            process.exitCode = 130;
        } else {
            console.error(
                chalk.bold.red("\nRelease build failed"),
                error instanceof Error ? error.message : error,
            );
            process.exitCode = error?.exitCode ?? 1;
        }
    }
}
