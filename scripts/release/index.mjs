import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
    createPrompt,
    ExitPromptError,
    isDownKey,
    isEnterKey,
    isNumberKey,
    isUpKey,
    useKeypress,
    useState,
} from "@inquirer/core";
import input from "@inquirer/input";
import chalk from "chalk";
import dayjs from "dayjs";
import ora from "ora";
import semver from "semver";
import { replaceVersion } from "../bump-version.mjs";
import { runBuild } from "./build-output.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const DOCKERFILE_PATH = path.join(REPO_ROOT, "Dockerfile");
export const IMAGE = "ghcr.io/bradleyhodges/stash:latest";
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

    if (semver.lt(version, "1.0.0") || branch === "nightly") return "alpha";
    if (branch === "master") return "stable";
    if (branch === "develop") return "beta";

    throw new Error(
        `Cannot determine the app tag for ${version} on ${branch || "detached HEAD"}. Use master, develop or nightly.`,
    );
};

const releaseChoices = [
    {
        key: "1",
        type: "patch",
        label: "Patch",
        description:
            "Backward-compatible bug fixes and minor internal improvements. Keep the current version.",
    },
    {
        key: "2",
        type: "minor",
        label: "Minor",
        description:
            "New functionality added in a backward-compatible way. Bump and commit the minor version.",
    },
    {
        key: "3",
        type: "major",
        label: "Major",
        description:
            "Backward-incompatible changes to the public API or core behavior. Bump and commit the major version.",
    },
];

/** Require an explicit release choice before creating a version commit. */
const chooseReleaseType = createPrompt((_, done) => {
    const [selected, setSelected] = useState("");
    const [highlighted, setHighlighted] = useState(0);

    useKeypress((key) => {
        // Wrap navigation so every highlighted index remains valid.
        if (isUpKey(key)) {
            setHighlighted(
                (highlighted - 1 + releaseChoices.length) %
                    releaseChoices.length,
            );
            return;
        }

        if (isDownKey(key)) {
            setHighlighted((highlighted + 1) % releaseChoices.length);
            return;
        }

        // Confirm the currently highlighted choice with Enter.
        if (isEnterKey(key)) {
            const choice = releaseChoices[highlighted];

            setSelected(choice.label);
            done(choice.type);
            return;
        }

        // Preserve the direct number shortcuts shown beside each choice.
        if (!isNumberKey(key)) return;

        const choiceIndex = releaseChoices.findIndex(
            ({ key: shortcut }) => shortcut === key.name,
        );

        if (choiceIndex < 0) return;

        const choice = releaseChoices[choiceIndex];

        setHighlighted(choiceIndex);
        setSelected(choice.label);
        done(choice.type);
    });

    if (selected) return `Release type: ${selected}`;

    return [
        chalk.bold.yellow("\nChoose a release type:"),
        "",
        ...releaseChoices.map(
            ({ key, label, description }, index) =>
                `  ${highlighted === index ? chalk.bold.cyanBright(">") : " "} ${chalk.bold(
                    highlighted === index
                        ? chalk.cyanBright(`[${key}] ${label}`)
                        : `[${key}] ${label}`,
                )} — ${chalk.dim(description)}`,
        ),
        "",
        chalk.dim("Use ↑/↓ and Enter, or press 1–3."),
    ].join("\n");
});

/** Prepare the chosen version and capture the source revision used for the image. */
export const prepareRelease = async (type, cwd = REPO_ROOT) => {
    if (!releaseChoices.some((choice) => choice.type === type))
        throw new Error(`Unknown release type: ${type}`);

    const file = path.join(cwd, "package.json");
    const source = await fs.readFile(file, "utf8");
    const manifest = JSON.parse(source.replace(/^\uFEFF/, ""));
    if (!isVersion(manifest.version))
        throw new Error(
            `Invalid package.json version: ${JSON.stringify(manifest.version)}`,
        );

    const version =
        type === "patch"
            ? manifest.version
            : semver.inc(manifest.version, type);
    const branch = readGit(cwd, "branch", "--show-current");
    const tag = releaseTag(branch, version);
    const pnpmVersion =
        manifest.pnpm ??
        manifest.packageManager?.match(/^pnpm@(\d+\.\d+\.\d+)/)?.[1];
    if (!pnpmVersion)
        throw new Error(
            "Unable to determine the pnpm version from package.json.",
        );

    if (type !== "patch") {
        // A path-limited commit leaves other staged files alone. Protect any edits to the manifest itself.
        if (readGit(cwd, "status", "--porcelain", "--", "package.json"))
            throw new Error(
                "package.json has uncommitted changes. Commit or stash those changes before preparing a version bump.",
            );

        const originalHead = readGit(cwd, "rev-parse", "HEAD");
        const updated = replaceVersion(source, manifest.version, version);
        const prefix = type === "major" ? "release(major)" : "release";
        await fs.writeFile(file, updated, "utf8");
        try {
            execFileSync(
                "git",
                [
                    "commit",
                    "--only",
                    "-m",
                    `${prefix}: prepare v${version}`,
                    "--",
                    "package.json",
                ],
                {
                    cwd,
                    env: { ...process.env, SKIP_VERSION_BUMP: "1" },
                    stdio: "inherit",
                },
            );
        } catch (error) {
            // A rejected hook or signing failure must not leave a pending bump or overwrite a later edit.
            if (
                readGit(cwd, "rev-parse", "HEAD") === originalHead &&
                (await fs.readFile(file, "utf8")) === updated
            )
                await fs.writeFile(file, source, "utf8");
            throw error;
        }
    }

    const head = readGit(cwd, "rev-parse", "--verify", "HEAD");
    if (type !== "patch") {
        const committed = JSON.parse(
            readGit(cwd, "show", `${head}:package.json`).replace(/^\uFEFF/, ""),
        );
        if (committed.version !== version)
            throw new Error(
                `The release commit contains v${committed.version}, expected v${version}.`,
            );
    }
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
 * Executes a process and streams its output to the terminal.
 *
 * @param {string} command - The executable to run.
 * @param {string[]} args - The executable arguments.
 * @returns {Promise<void>}
 */
export async function runCommand(command, args) {
    await new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            cwd: REPO_ROOT,
            stdio: "inherit",
            windowsHide: true,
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
    const type = await chooseReleaseType({});
    const release = await prepareRelease(type);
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

    const duration = await runBuild("docker", ["build", "--tag", IMAGE, "."], {
        cwd: REPO_ROOT,
    });
    ora().succeed(
        `${chalk.green("Image built")}  ${chalk.bold.cyanBright(IMAGE)}  ${chalk.dim(duration)}`,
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
