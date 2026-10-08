#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import {
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
    unlinkSync,
    writeFileSync,
} from "node:fs";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_NAME = "@cloudflare/kumo";
const REPOSITORY_URL = "https://github.com/cloudflare/kumo.git";
const UPSTREAM_SOURCE_PATH = path.join("packages", "kumo", "src");
const INCLUDE_ROOTS = [
    "components",
    "blocks",
    "utils",
    "primitives",
    "registry",
    "styles",
];
const EXCLUDED_FILE_PATTERNS = [/\.test\./, /\.type-spec\./];
const EXCLUDED_FILE_NAMES = new Set(["AGENTS.md"]);

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDirectory, "..", "..");
const targetRoot = path.join(
    repoRoot,
    "packages",
    "design-system",
    "components",
    "kumo",
);
const manifestPath = path.join(targetRoot, ".kumo-sync.json");

function parseArguments(argv) {
    const options = {
        dryRun: false,
        force: false,
        forceCss: false,
        keepTemp: false,
        skipConflicts: false,
        version: null,
    };

    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];

        if (arg === "--dry-run") {
            options.dryRun = true;
            continue;
        }

        if (arg === "--force") {
            options.force = true;
            continue;
        }

        if (arg === "--force-css") {
            options.forceCss = true;
            continue;
        }

        if (arg === "--skip-conflicts" || arg === "--ignore-conflicts") {
            options.skipConflicts = true;
            continue;
        }

        if (arg === "--keep-temp") {
            options.keepTemp = true;
            continue;
        }

        if (arg === "--help" || arg === "-h") {
            printHelp();
            process.exit(0);
        }

        if (arg === "--version") {
            options.version = argv[index + 1];
            index += 1;
            continue;
        }

        if (arg.startsWith("--version=")) {
            options.version = arg.slice("--version=".length);
            continue;
        }

        throw new Error(`Unknown argument: ${arg}`);
    }

    return options;
}

function printHelp() {
    console.log(`Usage: pnpm bump-kumo-ui [options]

Pull Cloudflare Kumo source into packages/design-system/components/kumo.

Options:
  --version <version>  Sync a specific @cloudflare/kumo version.
  --force              Re-apply the current version even when already synced.
  --force-css          Overwrite conflicting .css files with the upstream
                       version instead of treating them as conflicts.
  --skip-conflicts     Apply every non-conflicting file and leave files with
                       manual conflicts untouched (instead of stopping).
                       Alias: --ignore-conflicts.
  --dry-run            Report planned changes without writing files.
  --keep-temp          Keep cloned upstream repos for debugging.
  -h, --help           Show this message.
`);
}

function run(command, args, options = {}) {
    const result = spawnSync(command, args, {
        cwd: options.cwd ?? repoRoot,
        encoding: "utf8",
        stdio: options.stdio ?? "pipe",
    });

    if (result.error) {
        throw result.error;
    }

    if (result.status !== 0 && !options.allowFailure) {
        const stderr = result.stderr?.trim();
        const stdout = result.stdout?.trim();
        const details = [stderr, stdout].filter(Boolean).join("\n");
        throw new Error(
            `${command} ${args.join(" ")} failed with exit code ${result.status}${
                details ? `\n${details}` : ""
            }`,
        );
    }

    return result;
}

function readJson(filePath) {
    return JSON.parse(readFileSync(filePath, "utf8"));
}

function fetchJson(url) {
    return new Promise((resolve, reject) => {
        https
            .get(
                url,
                { headers: { accept: "application/json" } },
                (response) => {
                    if (
                        response.statusCode &&
                        response.statusCode >= 300 &&
                        response.statusCode < 400 &&
                        response.headers.location
                    ) {
                        fetchJson(response.headers.location).then(
                            resolve,
                            reject,
                        );
                        return;
                    }

                    if (response.statusCode !== 200) {
                        reject(
                            new Error(
                                `Request failed (${response.statusCode}) for ${url}`,
                            ),
                        );
                        response.resume();
                        return;
                    }

                    let body = "";
                    response.setEncoding("utf8");
                    response.on("data", (chunk) => {
                        body += chunk;
                    });
                    response.on("end", () => {
                        try {
                            resolve(JSON.parse(body));
                        } catch (error) {
                            reject(error);
                        }
                    });
                },
            )
            .on("error", reject);
    });
}

async function getLatestVersion() {
    const metadata = await fetchJson(
        `https://registry.npmjs.org/${encodeURIComponent(PACKAGE_NAME)}`,
    );
    const latest = metadata?.["dist-tags"]?.latest;

    if (typeof latest !== "string" || latest.length === 0) {
        throw new Error(
            `Could not find the latest dist-tag for ${PACKAGE_NAME}.`,
        );
    }

    return latest;
}

function getManifest() {
    if (!existsSync(manifestPath)) {
        return null;
    }

    return readJson(manifestPath);
}

function getTag(version) {
    return `${PACKAGE_NAME}@${version}`;
}

function cloneKumoSource(version, workingDirectory, label = "source") {
    const tag = getTag(version);
    const clonePath = path.join(workingDirectory, `kumo-${version}-${label}`);

    run("git", [
        "-c",
        "advice.detachedHead=false",
        "clone",
        "--quiet",
        "--depth",
        "1",
        "--branch",
        tag,
        "--filter=blob:none",
        "--sparse",
        REPOSITORY_URL,
        clonePath,
    ]);

    run("git", [
        "-C",
        clonePath,
        "sparse-checkout",
        "set",
        UPSTREAM_SOURCE_PATH,
        "--skip-checks",
    ]);

    const sourcePath = path.join(clonePath, UPSTREAM_SOURCE_PATH);

    if (!existsSync(sourcePath)) {
        throw new Error(
            `Could not find upstream Kumo source at ${UPSTREAM_SOURCE_PATH} for ${tag}.`,
        );
    }

    const commit = run("git", [
        "-C",
        clonePath,
        "rev-parse",
        "HEAD",
    ]).stdout.trim();

    return {
        commit,
        sourcePath,
        tag,
        version,
    };
}

function shouldIncludeFile(filePath) {
    const name = path.basename(filePath);

    if (EXCLUDED_FILE_NAMES.has(name)) {
        return false;
    }

    return !EXCLUDED_FILE_PATTERNS.some((pattern) => pattern.test(name));
}

function walkFiles(directory) {
    const entries = readdirSync(directory, { withFileTypes: true });
    const files = [];

    for (const entry of entries) {
        const entryPath = path.join(directory, entry.name);

        if (entry.isDirectory()) {
            files.push(...walkFiles(entryPath));
            continue;
        }

        if (entry.isFile() && shouldIncludeFile(entryPath)) {
            files.push(entryPath);
        }
    }

    return files;
}

function readSourceSnapshot(sourcePath) {
    const snapshot = new Map();
    const indexPath = path.join(sourcePath, "index.ts");

    if (existsSync(indexPath)) {
        snapshot.set("index.ts", readFileSync(indexPath, "utf8"));
    }

    for (const root of INCLUDE_ROOTS) {
        const directory = path.join(sourcePath, root);

        if (!existsSync(directory)) {
            continue;
        }

        for (const filePath of walkFiles(directory)) {
            const relativePath = path
                .relative(sourcePath, filePath)
                .split(path.sep)
                .join("/");
            snapshot.set(relativePath, readFileSync(filePath, "utf8"));
        }
    }

    return snapshot;
}

function getLocalText(relativePath) {
    const filePath = path.join(targetRoot, ...relativePath.split("/"));

    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
        return null;
    }

    return readFileSync(filePath, "utf8");
}

function writeLocalText(relativePath, text) {
    const filePath = path.join(targetRoot, ...relativePath.split("/"));
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, text);
}

function deleteLocalFile(relativePath) {
    const filePath = path.join(targetRoot, ...relativePath.split("/"));

    if (existsSync(filePath)) {
        unlinkSync(filePath);
    }
}

function attemptMerge(
    relativePath,
    localText,
    oldText,
    newText,
    workingDirectory,
) {
    const mergeDirectory = path.join(workingDirectory, "merge");
    mkdirSync(mergeDirectory, { recursive: true });

    const safeName = relativePath.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const localPath = path.join(mergeDirectory, `${safeName}.local`);
    const oldPath = path.join(mergeDirectory, `${safeName}.base`);
    const newPath = path.join(mergeDirectory, `${safeName}.new`);

    writeFileSync(localPath, localText);
    writeFileSync(oldPath, oldText);
    writeFileSync(newPath, newText);

    const result = run(
        "git",
        [
            "merge-file",
            "-p",
            "-L",
            `local:${relativePath}`,
            "-L",
            `upstream-base:${relativePath}`,
            "-L",
            `upstream-new:${relativePath}`,
            localPath,
            oldPath,
            newPath,
        ],
        { allowFailure: true },
    );

    return {
        conflict: result.status !== 0,
        mergedText: result.stdout,
    };
}

function createPlan(oldSnapshot, newSnapshot, workingDirectory, options = {}) {
    const relativePaths = new Set([
        ...oldSnapshot.keys(),
        ...newSnapshot.keys(),
    ]);
    const operations = [];
    const conflicts = [];

    for (const relativePath of [...relativePaths].sort()) {
        const oldText = oldSnapshot.get(relativePath) ?? null;
        const newText = newSnapshot.get(relativePath) ?? null;
        const localText = getLocalText(relativePath);

        if (oldText === null && newText !== null) {
            if (localText === null || localText === newText) {
                operations.push({ type: "write", relativePath, text: newText });
            } else {
                conflicts.push({
                    reason: "local-file-exists-for-new-upstream-file",
                    relativePath,
                    incomingText: newText,
                });
            }
            continue;
        }

        if (oldText !== null && newText === null) {
            if (localText === null) {
                continue;
            }

            if (localText === oldText) {
                operations.push({ type: "delete", relativePath });
            } else {
                operations.push({
                    type: "keep",
                    relativePath,
                    reason: "customized-file-removed-upstream",
                });
            }
            continue;
        }

        if (oldText === null || newText === null) {
            continue;
        }

        if (localText === null) {
            operations.push({ type: "write", relativePath, text: newText });
            continue;
        }

        if (localText === oldText) {
            if (oldText !== newText) {
                operations.push({ type: "write", relativePath, text: newText });
            }
            continue;
        }

        if (oldText === newText) {
            operations.push({
                type: "keep",
                relativePath,
                reason: "local-customization",
            });
            continue;
        }

        const merge = attemptMerge(
            relativePath,
            localText,
            oldText,
            newText,
            workingDirectory,
        );

        if (merge.conflict) {
            if (options.forceCss && relativePath.endsWith(".css")) {
                operations.push({
                    type: "write",
                    relativePath,
                    text: newText,
                    forced: true,
                });
                continue;
            }

            conflicts.push({
                reason: "merge-conflict",
                relativePath,
                incomingText: newText,
                mergedText: merge.mergedText,
            });
            continue;
        }

        if (merge.mergedText !== localText) {
            operations.push({
                type: "write",
                relativePath,
                text: merge.mergedText,
                merged: true,
            });
        }
    }

    return { conflicts, operations };
}

function summarizePlan(plan) {
    const counts = {
        delete: 0,
        forceCss: 0,
        keep: 0,
        merge: 0,
        write: 0,
    };

    for (const operation of plan.operations) {
        if (operation.type === "write" && operation.forced) {
            counts.forceCss += 1;
            continue;
        }

        if (operation.type === "write" && operation.merged) {
            counts.merge += 1;
            continue;
        }

        counts[operation.type] += 1;
    }

    return counts;
}

function writeIncomingConflicts(version, conflicts) {
    const incomingRoot = path.join(targetRoot, ".kumo-incoming", version);

    rmSync(incomingRoot, { force: true, recursive: true });

    for (const conflict of conflicts) {
        const incomingPath = path.join(
            incomingRoot,
            ...`${conflict.relativePath}.incoming`.split("/"),
        );
        mkdirSync(path.dirname(incomingPath), { recursive: true });
        writeFileSync(incomingPath, conflict.incomingText);

        if (conflict.mergedText) {
            const mergePath = path.join(
                incomingRoot,
                ...`${conflict.relativePath}.merge`.split("/"),
            );
            mkdirSync(path.dirname(mergePath), { recursive: true });
            writeFileSync(mergePath, conflict.mergedText);
        }
    }
}

function applyPlan(plan) {
    for (const operation of plan.operations) {
        if (operation.type === "write") {
            writeLocalText(operation.relativePath, operation.text);
            continue;
        }

        if (operation.type === "delete") {
            deleteLocalFile(operation.relativePath);
        }
    }
}

function writeManifest(upstream) {
    const manifest = {
        package: PACKAGE_NAME,
        repository: REPOSITORY_URL,
        version: upstream.version,
        tag: upstream.tag,
        commit: upstream.commit,
        sourcePath: UPSTREAM_SOURCE_PATH.split(path.sep).join("/"),
        targetPath: "packages/design-system/components/kumo",
        include: ["index.ts", ...INCLUDE_ROOTS],
        exclude: ["*.test.*", "*.type-spec.*", "AGENTS.md"],
        updatedAt: new Date().toISOString(),
    };

    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 4)}\n`);
}

function ensureGitIsAvailable() {
    run("git", ["--version"]);
}

async function main() {
    const options = parseArguments(process.argv.slice(2));
    ensureGitIsAvailable();

    const manifest = getManifest();
    const currentVersion = manifest?.version ?? null;
    const targetVersion = options.version ?? (await getLatestVersion());

    if (!targetVersion) {
        throw new Error(
            `Could not resolve the latest ${PACKAGE_NAME} version.`,
        );
    }

    if (currentVersion === targetVersion && !options.force) {
        console.log(`${PACKAGE_NAME} is already synced at ${targetVersion}.`);
        console.log(
            "Use --force to refresh the local mirror from the same upstream tag.",
        );
        return;
    }

    if (
        !currentVersion &&
        existsSync(targetRoot) &&
        readdirSync(targetRoot).length > 0
    ) {
        throw new Error(
            "Kumo components already exist but no .kumo-sync.json manifest was found. Add a manifest or clear the target before first sync.",
        );
    }

    const workingDirectory = path.join(
        tmpdir(),
        `aura-kumo-sync-${Date.now().toString(36)}`,
    );
    mkdirSync(workingDirectory, { recursive: true });

    try {
        const newUpstream = cloneKumoSource(
            targetVersion,
            workingDirectory,
            "new",
        );
        const newSnapshot = readSourceSnapshot(newUpstream.sourcePath);
        const oldSnapshot = currentVersion
            ? currentVersion === targetVersion
                ? readSourceSnapshot(newUpstream.sourcePath)
                : readSourceSnapshot(
                      cloneKumoSource(currentVersion, workingDirectory, "old")
                          .sourcePath,
                  )
            : new Map();

        const plan = createPlan(
            oldSnapshot,
            newSnapshot,
            workingDirectory,
            options,
        );
        const counts = summarizePlan(plan);

        const summaryParts = [
            `${counts.write} writes`,
            `${counts.merge} merges`,
            `${counts.delete} deletes`,
            `${counts.keep} kept custom files`,
        ];

        if (counts.forceCss > 0) {
            summaryParts.push(`${counts.forceCss} forced css overwrites`);
        }

        console.log(
            `Kumo sync ${currentVersion ?? "empty"} -> ${targetVersion}: ${summaryParts.join(", ")}.`,
        );

        if (plan.conflicts.length > 0) {
            writeIncomingConflicts(targetVersion, plan.conflicts);
            console.error(
                options.skipConflicts
                    ? "\nKumo sync is skipping files with manual conflicts:"
                    : "\nKumo sync stopped because manual conflicts were detected:",
            );
            for (const conflict of plan.conflicts) {
                console.error(
                    `  - ${conflict.relativePath}: ${conflict.reason}`,
                );
            }
            console.error(
                `\nIncoming files were written under ${path.relative(repoRoot, path.join(targetRoot, ".kumo-incoming", targetVersion))}.`,
            );

            if (!options.skipConflicts) {
                process.exitCode = 1;
                return;
            }

            console.error(
                "\nContinuing with the remaining files because --skip-conflicts was set.",
            );
        }

        if (options.dryRun) {
            console.log("Dry run complete. No files were written.");
            return;
        }

        mkdirSync(targetRoot, { recursive: true });
        applyPlan(plan);
        writeManifest(newUpstream);
        console.log(
            `Synced ${PACKAGE_NAME} ${targetVersion} into ${path.relative(repoRoot, targetRoot)}.`,
        );
    } finally {
        if (!options.keepTemp) {
            rmSync(workingDirectory, { force: true, recursive: true });
        } else {
            console.log(`Kept temporary Kumo clones at ${workingDirectory}`);
        }
    }
}

try {
    await main();
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}
