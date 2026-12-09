import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import semanticRelease from "semantic-release";
import { prepare as publishImage } from "./docker.mjs";
import { generateNotes } from "./notes.mjs";

const INITIAL_VERSION = "0.8.2";
const RELEASE_TAG_PATTERN = /^v\d+\.\d+\.\d+$/m;

/** Run Git with the checkout and credentials supplied by the release workflow. */
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

/** Publish the first version before there is a previous tag to version from. */
const initialRelease = (dryRun) => {
    const gitTag = `v${INITIAL_VERSION}`;
    const gitHead = git("rev-parse", "HEAD");
    const nextRelease = { version: INITIAL_VERSION, gitTag, gitHead };
    const context = {
        cwd: process.cwd(),
        nextRelease,
        options: { dryRun },
        logger: console,
    };

    const notes = generateNotes({}, context);
    console.log(`First Stash release: ${gitTag} (alpha)\n\n${notes}`);
    if (dryRun) return;

    // The first release's version and changelog are reviewed on the protected branch
    const changelog = readFileSync("CHANGELOG.md", "utf8").replaceAll(
        "\r\n",
        "\n",
    );
    if (!changelog.startsWith(notes))
        throw new Error(
            `Update CHANGELOG.md with the rendered notes for ${gitTag} on stable.`,
        );

    // Reject stale dispatches and avoid rebuilding an already published version
    const [stableHead] = git(
        "ls-remote",
        "--exit-code",
        "origin",
        "refs/heads/stable",
    ).split(/\s/);
    if (gitHead !== stableHead)
        throw new Error(
            "Stable has advanced. Dispatch the release from its current head.",
        );
    if (git("ls-remote", "origin", `refs/tags/${gitTag}`))
        throw new Error(`${gitTag} already exists on origin.`);

    // Tag the reviewed commit only after both image pushes succeed
    publishImage({}, context);
    git("tag", gitTag, gitHead);
    git("push", "origin", `refs/tags/${gitTag}`);

    return gitTag;
};

/** Preview by default and hand a successfully pushed tag to the GitHub Release job. */
const run = async () => {
    const { values } = parseArgs({
        options: { "dry-run": { type: "boolean", default: true } },
        allowNegative: true,
    });
    const dryRun = values["dry-run"];
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: GitHub Actions supplies the output file outside Turborepo.
    const output = process.env.GITHUB_OUTPUT;

    if (!dryRun && (!output || git("branch", "--show-current") !== "stable"))
        throw new Error("Publish from the GitHub release workflow on stable.");

    // Once a version is tagged in this history, use Conventional Commits as usual
    const hasVersionTag = RELEASE_TAG_PATTERN.test(
        git("tag", "--merged", "HEAD"),
    );
    const tag = hasVersionTag
        ? (await semanticRelease({ dryRun }))?.nextRelease?.gitTag
        : initialRelease(dryRun);

    if (!dryRun && tag) appendFileSync(output, `tag=${tag}\n`);
};

await run();
