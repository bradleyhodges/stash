import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const commitPattern = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const stableVersionPattern =
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u;

const run = (command, args, cwd) => {
    const result = spawnSync(command, args, {
        cwd,
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 120_000,
        windowsHide: true,
    });

    if (result.error) {
        throw new Error(`${command}: ${result.error.message}`, {
            cause: result.error,
        });
    }

    return result;
};

const checked = (result, action) => {
    if (result.status !== 0) {
        const detail = result.stderr.trim();
        throw new Error(
            `${action} failed (${result.signal ?? result.status})${detail ? `: ${detail}` : ""}`,
        );
    }

    return result.stdout.trim();
};

/**
 * Publishes a stable GitHub Release after its Docker image has been pushed.
 * The version comes from the root package.json at the exact build commit.
 *
 * @param {object} options
 * @param {string} options.commit Full commit SHA used for the Docker build.
 * @param {string} [options.previousTag] Override GitHub's notes comparison tag.
 * @param {string} [options.cwd] Directory inside the Git checkout.
 * @returns {{ tag: string, url: string, alreadyPublished: boolean }}
 */
export const publishGitHubRelease = ({
    commit,
    previousTag,
    cwd = process.cwd(),
}) => {
    if (typeof commit !== "string" || !commitPattern.test(commit)) {
        throw new Error(
            "Pass the full Git commit SHA used by the Docker build.",
        );
    }

    const git = (...args) => run("git", args, cwd);
    const gitText = (action, ...args) => checked(git(...args), action);

    if (
        gitText(
            "Verify release commit",
            "rev-parse",
            "--verify",
            `${commit}^{commit}`,
        ) !== commit
    ) {
        throw new Error(
            "The supplied SHA must identify the release commit itself.",
        );
    }

    const { version } = JSON.parse(
        gitText("Read committed version", "show", `${commit}:package.json`),
    );

    if (typeof version !== "string" || !stableVersionPattern.test(version)) {
        throw new Error(
            "The release commit must contain a stable X.Y.Z version in package.json.",
        );
    }

    const tag = `v${version}`;
    const ref = `refs/tags/${tag}`;

    if (previousTag !== undefined) {
        if (
            typeof previousTag !== "string" ||
            !previousTag ||
            previousTag.startsWith("-") ||
            previousTag === tag
        ) {
            throw new Error(
                "The previous tag must be a different, valid Git tag.",
            );
        }

        gitText(
            "Validate previous tag",
            "check-ref-format",
            `refs/tags/${previousTag}`,
        );
    }

    // Pin Git and GitHub CLI operations to the same repository.
    const origin = gitText(
        "Read origin push URL",
        "remote",
        "get-url",
        "--all",
        "--push",
        "origin",
    );
    const repoMatch =
        /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/iu.exec(
            origin,
        );

    if (!repoMatch) {
        throw new Error(
            "Configure origin with one standard github.com HTTPS or SSH push URL.",
        );
    }

    const repo = repoMatch[1];
    const gh = (...args) => run("gh", args, cwd);

    const readRemoteTag = () => {
        // Query the push URL in case origin has a different fetch URL.
        const output = gitText(
            "Read remote tag",
            "ls-remote",
            "--",
            origin,
            ref,
            `${ref}^{}`,
        );
        const refs = new Map(
            output
                .split("\n")
                .filter(Boolean)
                .map((line) => {
                    const [oid, name] = line.split("\t");
                    return [name, oid];
                }),
        );

        // An annotated tag has a separate object ID. Compare its target commit.
        return refs.get(`${ref}^{}`) ?? refs.get(ref);
    };

    const readRelease = () => {
        const result = gh(
            "api",
            "--hostname",
            "github.com",
            "--include",
            `repos/${repo}/releases/tags/${encodeURIComponent(tag)}`,
        );

        const status = /^HTTP\/\S+\s+(\d{3})\b/u.exec(result.stdout)?.[1];
        if (status === "404") return undefined;

        const response = checked(result, "Look up GitHub Release");
        const bodyStart = /\r?\n\r?\n/u.exec(response);

        if (!bodyStart) {
            throw new Error("GitHub returned an unreadable release response.");
        }

        const release = JSON.parse(
            response.slice(bodyStart.index + bodyStart[0].length),
        );

        if (
            release.tag_name !== tag ||
            release.draft ||
            release.prerelease ||
            !release.html_url
        ) {
            throw new Error(
                `An existing GitHub Release for ${tag} is not a published stable release.`,
            );
        }

        return release.html_url;
    };

    const assertTarget = (target, location) => {
        if (target !== undefined && target !== commit) {
            throw new Error(
                `${location} tag ${tag} points to ${target}, not ${commit}. Refusing to move it.`,
            );
        }
    };

    const existingRemote = readRemoteTag();
    assertTarget(existingRemote, "Remote");

    const existingRelease = readRelease();
    if (existingRelease) {
        if (!existingRemote) {
            throw new Error(
                `GitHub Release ${tag} exists but its Git tag is missing.`,
            );
        }

        return { tag, url: existingRelease, alreadyPublished: true };
    }

    if (!existingRemote) {
        const localTag = git("show-ref", "--verify", "--quiet", ref);

        if (localTag.status === 1) {
            checked(
                git("tag", "-a", "-m", `Release ${tag}`, "--", tag, commit),
                "Create release tag",
            );
        } else {
            checked(localTag, "Check local release tag");
        }

        assertTarget(
            gitText(
                "Read local tag target",
                "rev-parse",
                "--verify",
                `${ref}^{}`,
            ),
            "Local",
        );

        const push = git(
            "push",
            "--no-follow-tags",
            "--",
            origin,
            `${ref}:${ref}`,
        );
        const remoteAfterPush = readRemoteTag();
        assertTarget(remoteAfterPush, "Remote");

        if (!remoteAfterPush) {
            checked(push, "Push release tag");
            throw new Error(
                `Could not verify ${tag} after pushing it. Retry with the same commit.`,
            );
        }
    }

    const create = gh(
        "release",
        "create",
        tag,
        "--repo",
        `github.com/${repo}`,
        "--verify-tag",
        "--generate-notes",
        "--title",
        `Stash ${tag}`,
        ...(previousTag ? ["--notes-start-tag", previousTag] : []),
    );

    if (create.status === 0 && create.stdout.trim()) {
        return { tag, url: create.stdout.trim(), alreadyPublished: false };
    }

    // Reconcile a concurrent release or a response lost after GitHub accepted it.
    const recovered = readRelease();
    if (recovered) {
        return { tag, url: recovered, alreadyPublished: true };
    }

    checked(create, "Create GitHub Release");
    throw new Error(
        `Could not verify GitHub Release ${tag}. Retry with the same commit.`,
    );
};

// Invoke directly to resume publication without rebuilding the Docker image.
if (
    process.argv[1] &&
    resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    try {
        const [commit, previousTag, ...extra] = process.argv.slice(2);

        if (!commit || extra.length) {
            throw new Error(
                "Usage: node publish-github-release.mjs <commit-sha> [previous-tag]",
            );
        }

        const { url, alreadyPublished } = publishGitHubRelease({
            commit,
            previousTag,
        });
        console.log(
            `${alreadyPublished ? "Already published" : "Published"} ${url}`,
        );
    } catch (error) {
        console.error(`Release publication failed: ${error.message}`);
        process.exitCode = 1;
    }
}
