// scripts/bump-version.mjs
//
// Usage:
//   node scripts/bump-version.mjs --commit "fix(server): handle timeout"
//   node scripts/bump-version.mjs --commit-file ./commit-message.txt
//
//   node scripts/bump-version.mjs <commit-message-file>  (Husky commit-msg)
//   node scripts/bump-version.mjs --post-commit          (Husky post-commit)
//
// Requires Node.js 18+ and Git 2.31+.

import { spawnSync } from "node:child_process";
import {
    existsSync,
    lstatSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const FILE = "package.json";
// const MINOR = new Set(["release", "fix"]);

const HEADER = /^([a-z][a-z0-9-]*)(?:\(([^()\r\n]+)\))?(!)?:[ \t]+\S/i;
const SEMVER =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

const decoder = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
});

/**
 * Run Git directly, preserving the current repository and hook environment.
 *
 * @param {string[]} args
 * @param {{
 *     input?: string | Buffer,
 *     env?: NodeJS.ProcessEnv,
 *     codes?: number[],
 * }} [options]
 */
const git = (args, { input, env = process.env, codes = [0] } = {}) => {
    const result = spawnSync("git", args, {
        input,
        env,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
    });

    if (result.error) throw result.error;

    if (!codes.includes(result.status)) {
        const detail = result.stderr.toString("utf8").trim();
        throw new Error(
            detail ||
                `git ${args[0]} failed (${result.signal ?? result.status})`,
        );
    }

    return result;
};

const output = (args, options) => decoder.decode(git(args, options).stdout);
const gitPath = (args, options) => output(args, options).replace(/\r?\n$/, "");
const skip = (reason) =>
    console.warn(`[bump-version] Skipping automatic bump: ${reason}`);

/**
 * Classify the final commit message. Major rules take precedence.
 *
 * @param {string} message
 * @returns {"major" | "minor" | "patch"}
 */
const classify = (message) => {
    const [subject] = message.split("\n", 1);
    const header = HEADER.exec(subject);
    // const type = header?.[1].toLowerCase();
    // const scope = header?.[2]?.trim().toLowerCase();

    if (/\bBREAKING[ -]CHANGE\b/.test(message) || header?.[3] === "!") {
        return "major";
    }
    return "patch";
};

/**
 * Increment a SemVer version using npm-style prerelease promotion.
 *
 * @param {string} version
 * @param {"major" | "minor" | "patch"} bump
 * @returns {string}
 */
const increment = (version, bump) => {
    const match = SEMVER.exec(version);

    if (
        !match ||
        match[0] !== version ||
        match[4]?.split(".").some((id) => /^0\d+$/.test(id))
    ) {
        throw new Error(`Invalid SemVer: ${JSON.stringify(version)}`);
    }

    const [, a, b, c, prerelease] = match;
    const [major, minor, patch] = [a, b, c].map(BigInt);

    if (bump === "major") {
        const promote = prerelease && minor === 0n && patch === 0n;
        return `${promote ? major : major + 1n}.0.0`;
    }

    if (bump === "minor") {
        const promote = prerelease && patch === 0n;
        return `${major}.${promote ? minor : minor + 1n}.0`;
    }

    return `${major}.${minor}.${prerelease ? patch : patch + 1n}`;
};

/**
 * Locate the top-level version token so the edit preserves formatting, nested
 * version fields, line endings, and the presence or absence of a final newline.
 *
 * @param {string} source
 * @returns {{version: string, start: number, end: number}}
 */
const locateVersion = (source) => {
    const manifest = JSON.parse(source.replace(/^\uFEFF/, ""));
    if (typeof manifest?.version !== "string") {
        throw new Error(`${FILE} needs a version string`);
    }

    const tokens = /"(?:[^"\\]|\\[\s\S])*"|[{}[\]]/g;
    const value = /\s*:\s*("(?:[^"\\]|\\[\s\S])*")?/y;

    let depth = 0;
    let found;

    for (const { 0: token, index } of source.matchAll(tokens)) {
        if (token === "{" || token === "[") {
            depth++;
        } else if (token === "}" || token === "]") {
            depth--;
        } else if (depth === 1 && JSON.parse(token) === "version") {
            value.lastIndex = index + token.length;
            const property = value.exec(source);

            // A JSON string value can itself contain the word "version".
            if (!property) continue;
            if (found || !property[1])
                throw new Error(`Ambiguous version in ${FILE}`);

            found = {
                version: manifest.version,
                start: value.lastIndex - property[1].length,
                end: value.lastIndex,
            };
        }
    }

    if (!found) throw new Error(`Cannot locate version in ${FILE}`);
    return found;
};

/**
 * Emit one side of a unified patch, including Git's missing-newline marker.
 *
 * @param {string} text
 * @param {"+" | "-"} prefix
 */
const patchSide = (text, prefix) => {
    const lines = text.split("\n");
    const hasNewline = text.endsWith("\n");
    if (hasNewline) lines.pop();

    const body = lines.map((line) => `${prefix + line}\n`).join("");

    return {
        count: lines.length,
        body: body + (hasNewline ? "" : "\\ No newline at end of file\n"),
    };
};

/** Replace only the top-level version, retaining independently staged or unstaged edits. */
export const replaceVersion = (source, previous, next) => {
    const { version, start, end } = locateVersion(source);
    return version === previous
        ? source.slice(0, start) + JSON.stringify(next) + source.slice(end)
        : source;
};

/** An ordinary commit has one parent. Historical operations retain their original versions. */
const planBump = (message) => {
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: Git runs this hook outside Turborepo.
    if (process.env.SKIP_VERSION_BUMP === "1") return;
    const markers = [
        "MERGE_HEAD",
        "CHERRY_PICK_HEAD",
        "REVERT_HEAD",
        "rebase-merge",
        "rebase-apply",
        "sequencer",
    ];
    if (
        gitPath([
            "rev-parse",
            ...markers.flatMap((name) => ["--git-path", name]),
        ])
            .split(/\r?\n/)
            .some((file) => existsSync(file))
    )
        return;

    const head = git(["rev-parse", "--verify", "--quiet", "HEAD"], {
        codes: [0, 1],
    });
    if (head.status !== 0 || !output(["ls-tree", "HEAD", "--", FILE])) return;

    const entry = indexEntry();
    if (!entry) return skip("no ordinary package.json index entry");
    const version = locateVersion(
        output(["cat-file", "blob", entry.oid]),
    ).version;
    if (
        version !==
        locateVersion(output(["cat-file", "blob", "HEAD:package.json"])).version
    )
        return;

    const bump = classify(message);
    return {
        parent: decoder.decode(head.stdout).trim(),
        tree: gitPath(["write-tree"]),
        version,
        next: increment(version, bump),
        bump,
        ...entry,
    };
};

/** Honour deletion, conflict, skip-worktree and assume-unchanged entries. */
const indexEntry = () => {
    const entry = /^H (100(?:644|755)) ([a-f0-9]+) 0\tpackage\.json\0$/.exec(
        output(["ls-files", "-v", "--stage", "-z", "--", FILE]),
    );
    return entry && { mode: entry[1], oid: entry[2] };
};

/** Sync only the version token into each of Git's two local copies. */
const syncCheckout = ({ version, next }) => {
    const entry = indexEntry();
    if (!entry) return;
    const original = output(["cat-file", "blob", entry.oid]);
    const updated = replaceVersion(original, version, next);
    if (updated !== original) {
        const before = patchSide(original, "-");
        const after = patchSide(updated, "+");
        const patch = [
            "--- a/package.json\n+++ b/package.json\n",
            `@@ -1,${before.count} +1,${after.count} @@\n`,
            before.body,
            after.body,
        ].join("");
        git(
            [
                "-c",
                "apply.ignoreWhitespace=false",
                "apply",
                "--cached",
                "--whitespace=nowarn",
                "-",
            ],
            { input: patch },
        );
    }

    if (!lstatSync(FILE, { throwIfNoEntry: false })?.isFile()) return;
    const workingBytes = readFileSync(FILE);
    let working;
    let changed;
    try {
        working = decoder.decode(workingBytes);
        changed = replaceVersion(working, version, next);
    } catch {
        console.warn(
            "[bump-version] Preserved an unfinished working-copy edit to package.json.",
        );
        return;
    }
    if (changed !== working) writeFileSync(FILE, changed);
};

/** Git finalises its commit tree before commit-msg. Bind a bump to the validated tree and parent. */
const ticketPath = () =>
    gitPath(["rev-parse", "--git-path", "stash-version-bump.json"]);

/** Complete only the commit for which commit-msg authorised a bump. */
const finishCommit = () => {
    const ticket = ticketPath();
    if (!existsSync(ticket)) return;
    const plan = JSON.parse(readFileSync(ticket, "utf8"));
    rmSync(ticket);
    const [head, parents, tree] = gitPath([
        "show",
        "-s",
        "--format=%H%n%P%n%T",
        "HEAD",
    ]).split(/\r?\n/);
    if (parents !== plan.parent || tree !== plan.tree) return;

    // Build the replacement tree from the committed snapshot, even for path-limited commits.
    const directory = mkdtempSync(join(tmpdir(), "stash-bump-"));
    try {
        const env = {
            ...process.env,
            GIT_INDEX_FILE: join(directory, "index"),
        };
        const source = output(["cat-file", "blob", plan.oid]);
        const blob = gitPath(["hash-object", "-w", "--stdin"], {
            input: replaceVersion(source, plan.version, plan.next),
        });
        git(["read-tree", tree], { env });
        git(
            ["update-index", "--cacheinfo", [plan.mode, blob, FILE].join(",")],
            { env },
        );
        const bumpedTree = gitPath(["write-tree"], { env });

        // Preserve the original author, committer and message. Signed commits must be signed again.
        const original = git(["cat-file", "commit", head]).stdout;
        const end = original.indexOf("\n\n");
        if (end < 0) throw new Error("Invalid Git commit object");
        const headers = original.subarray(0, end).toString("utf8");
        let commit;
        if (/^gpgsig(?:-sha256)? /m.test(headers)) {
            const identity = gitPath([
                "show",
                "-s",
                "--format=%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI",
                head,
            ]).split("\0");
            const [an, ae, ad, cn, ce, cd] = identity;
            commit = gitPath(["commit-tree", bumpedTree, "-p", parents, "-S"], {
                input: original.subarray(end + 2),
                env: {
                    ...process.env,
                    GIT_AUTHOR_NAME: an,
                    GIT_AUTHOR_EMAIL: ae,
                    GIT_AUTHOR_DATE: ad,
                    GIT_COMMITTER_NAME: cn,
                    GIT_COMMITTER_EMAIL: ce,
                    GIT_COMMITTER_DATE: cd,
                },
            });
        } else {
            // Keep even non-UTF-8 messages and extra commit headers byte-for-byte.
            const firstLine = original.indexOf("\n");
            commit = gitPath(["hash-object", "-t", "commit", "-w", "--stdin"], {
                input: Buffer.concat([
                    Buffer.from(`tree ${bumpedTree}`),
                    original.subarray(firstLine),
                ]),
            });
        }
        git([
            "update-ref",
            "-m",
            `bump-version: ${plan.next}`,
            "HEAD",
            commit,
            head,
        ]);
        syncCheckout(plan);
        console.log(
            `[bump-version] ${plan.version} → ${plan.next} (${plan.bump}), commit ${commit.slice(0, 8)}`,
        );
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
};

const main = () => {
    const args = process.argv.slice(2);
    const [mode, input] = args;

    if (args.length === 1 && mode === "--post-commit") return finishCommit();
    const hook = args.length === 1 && !mode.startsWith("--");
    if (
        !hook &&
        (args.length !== 2 || !["--commit", "--commit-file"].includes(mode))
    )
        throw new Error(
            "Expected a Git message file, --post-commit, --commit <message>, or --commit-file <path>.",
        );
    const raw = hook
        ? readFileSync(mode, "utf8")
        : mode === "--commit"
          ? input
          : readFileSync(input, "utf8");
    if (raw.includes("\0"))
        throw new Error("Commit message contains a NUL character.");

    const content = raw
        .replace(/^\uFEFF/, "")
        .replace(/\r\n/g, "\n")
        .split(
            /^.+ ------------------------ >8 ------------------------[ \t]*$/m,
            1,
        )[0];

    const message = output(["stripspace", "--strip-comments"], {
        input: content,
    });
    if (!message.trim()) throw new Error("Commit message is empty.");

    if (hook) {
        const ticket = ticketPath();
        rmSync(ticket, { force: true });
        const plan = planBump(message);
        if (plan) writeFileSync(ticket, JSON.stringify(plan), { flag: "wx" });
        return;
    }
    // The explicit wrappers also work in repositories without Husky installed.
    if (gitPath(["rev-parse", "--show-prefix"]))
        throw new Error("Run the wrapper from the repository root.");
    const plan = planBump(message);
    if (
        plan &&
        git(["diff", "--cached", "--quiet", "--"], { codes: [0, 1] }).status ===
            1
    )
        syncCheckout(plan);

    const result = spawnSync(
        "git",
        ["commit", "--cleanup=verbatim", "--file=-"],
        {
            input: message,
            stdio: ["pipe", "inherit", "inherit"],
            windowsHide: true,
        },
    );

    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
};

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
    try {
        main();
    } catch (error) {
        console.error(`[bump-version] ${error.message}`);
        process.exitCode = 1;
    }
}
