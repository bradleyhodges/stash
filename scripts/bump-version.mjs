// scripts/bump-version.mjs
//
// Usage:
//   node scripts/bump-version.mjs --commit "fix(server): handle timeout"
//   node scripts/bump-version.mjs --commit-file ./commit-message.txt
//
// An existing .husky/commit-msg invocation passing "$1" may be removed.
// If retained, it exits successfully without checking the version.
//
// Requires Node.js 18+ and Git 2.31+.

import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const FILE = "package.json";
const MINOR = new Set(["feat", "fix", "release", "perf"]);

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
    const type = header?.[1].toLowerCase();
    const scope = header?.[2]?.trim().toLowerCase();

    if (
        /\bBREAKING[ -]CHANGE\b/.test(message) ||
        header?.[3] === "!" ||
        (type === "release" && scope === "major")
    ) {
        return "major";
    }

    if (MINOR.has(type) || (type === "refactor" && scope === "perf")) {
        return "minor";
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

    const body = lines.map((line) => prefix + line + "\n").join("");

    return {
        count: lines.length,
        body: body + (hasNewline ? "" : "\\ No newline at end of file\n"),
    };
};

/**
 * Stage the automatic bump before Git starts constructing the commit.
 *
 * A version already staged by the caller wins. This also makes retries safe
 * when a previous attempt staged a bump before a later Git hook failed.
 *
 * @param {string} message
 */
const stageBump = (message) => {
    if (process.env.SKIP_VERSION_BUMP === "1") return;

    if (gitPath(["rev-parse", "--show-prefix"])) {
        throw new Error("Run the wrapper from the repository root.");
    }

    const markers = [
        "MERGE_HEAD",
        "CHERRY_PICK_HEAD",
        "REVERT_HEAD",
        "rebase-merge",
        "rebase-apply",
        "sequencer",
    ];
    const paths = gitPath([
        "rev-parse",
        ...markers.flatMap((name) => ["--git-path", name]),
    ]);

    if (paths.split(/\r?\n/).some((path) => existsSync(path))) return;

    if (process.env.GIT_INDEX_FILE) {
        const env = { ...process.env };
        delete env.GIT_INDEX_FILE;

        const index = gitPath(
            ["rev-parse", "--path-format=absolute", "--git-path", "index"],
            { env },
        );

        if (resolve(index) !== resolve(process.env.GIT_INDEX_FILE)) {
            return skip("alternate Git index");
        }
    }

    const diff = git(["diff", "--cached", "--quiet", "--no-ext-diff", "--"], {
        codes: [0, 1],
    });

    // An empty staging area should retain Git's ordinary behaviour.
    if (diff.status === 0) return;

    // The first commit containing package.json establishes the initial version.
    const head = git(["rev-parse", "--verify", "--quiet", "HEAD"], {
        codes: [0, 1],
    });
    if (head.status === 1) return;
    if (!output(["ls-tree", "-z", "HEAD", "--", FILE])) return;

    const entry = output(["ls-files", "-v", "--stage", "-z", "--", FILE]);
    const staged = /^H 100(?:644|755) ([a-f0-9]+) 0\tpackage\.json\0$/.exec(
        entry,
    );

    if (!staged) return skip(`${FILE} has no ordinary stage-zero entry`);

    const original = output(["cat-file", "blob", staged[1]]);
    const current = locateVersion(original);
    const previous = locateVersion(
        output(["cat-file", "blob", `HEAD:${FILE}`]),
    );

    // Accept any explicitly staged version. Also covers a retry after a bump.
    if (current.version !== previous.version) return;

    const stat = lstatSync(FILE, { throwIfNoEntry: false });
    if (!stat?.isFile())
        return skip(`${FILE} is missing or is not a regular file`);

    // Compare actual contents using Git's configured clean filters. This
    // preserves partially staged edits and handles CRLF checkouts correctly.
    const workingHash = gitPath(["hash-object", `--path=${FILE}`, "--stdin"], {
        input: readFileSync(FILE),
    });

    if (workingHash !== staged[1]) return skip(`${FILE} has unstaged edits`);

    const bump = classify(message);
    const next = increment(current.version, bump);
    const updated =
        original.slice(0, current.start) +
        JSON.stringify(next) +
        original.slice(current.end);

    const before = patchSide(original, "-");
    const after = patchSide(updated, "+");
    const patch = [
        `--- a/${FILE}\n`,
        `+++ b/${FILE}\n`,
        `@@ -1,${before.count} +1,${after.count} @@\n`,
        before.body,
        after.body,
    ].join("");

    git(
        [
            "-c",
            "apply.ignoreWhitespace=false",
            "apply",
            "--index",
            "--whitespace=nowarn",
            "-",
        ],
        { input: patch },
    );

    console.log(`[bump-version] ${current.version} → ${next} (${bump})`);
};

const main = () => {
    const args = process.argv.slice(2);
    const [mode, input] = args;

    // Existing Husky commit-msg entry. Ordinary Git commits proceed directly.
    if (args.length === 1 && !mode.startsWith("--")) return;

    if (args.length !== 2 || !["--commit", "--commit-file"].includes(mode)) {
        throw new Error(
            'Usage: bump-version.mjs --commit "<message>" | --commit-file <path>',
        );
    }

    const raw = mode === "--commit" ? input : readFileSync(input, "utf8");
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

    stageBump(message);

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

try {
    main();
} catch (error) {
    console.error(`[bump-version] ${error.message}`);
    process.exitCode = 1;
}
