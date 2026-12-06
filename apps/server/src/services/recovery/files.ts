import { createHash } from "node:crypto";
import { constants, createWriteStream, type Stats } from "node:fs";
import {
    lstat,
    mkdir,
    open,
    opendir,
    readdir,
    realpath,
    rename,
    rm,
    statfs,
} from "node:fs/promises";
import { isAbsolute, join, parse, resolve } from "node:path";
import { pipeline } from "node:stream/promises";

import { z } from "zod";

import { writeArchiveFile } from "../backups/archive.js";
import {
    privateDirectory,
    readPrivateJson,
    syncDirectory,
    writePrivateJson,
} from "../backups/private-files.js";
import { canonicalServicePath, containsPath } from "../paths.js";

const operationId = z.uuid();
const identitySchema = z.strictObject({
    ino: z.string(),
    dev: z.string(),
    directory: z.boolean(),
});
const entrySchema = z.strictObject({
    name: z.string().min(1).max(255),
    previous: identitySchema.nullable(),
    replacement: identitySchema.nullable(),
});
const journalFields = {
    id: operationId,
    phase: z.enum([
        "preparing",
        "prepared",
        "installed",
        "committed",
        "rolled_back",
    ]),
    roots: z
        .array(
            z.strictObject({
                target: z.string(),
                preserve: z.array(z.string()).max(20),
                identity: identitySchema,
                workspaceIdentity: identitySchema.nullable(),
            }),
        )
        .min(1)
        .max(4),
};
const journalSchema = z.discriminatedUnion("version", [
    z.strictObject({
        ...journalFields,
        version: z.literal(1),
        binding: z
            .string()
            .regex(/^[a-f0-9]{64}$/)
            .nullable(),
    }),
    z.strictObject({
        ...journalFields,
        version: z.literal(2),
        binding: z
            .string()
            .regex(/^[a-f0-9]{128}$/)
            .nullable(),
    }),
]);
type Identity = z.infer<typeof identitySchema>;
type Entry = z.infer<typeof entrySchema>;
type Journal = z.infer<typeof journalSchema>;

export interface RecoveryFileRoot {
    target: string;
    /** The archive root that replays into this mount. */
    archiveRoot?: "storage" | "application";
    /** Existing instance credentials, such as application/pro, must never come from an archive. */
    preserve?: readonly string[];
}

export interface RecoveryFileEntry {
    root: NonNullable<RecoveryFileRoot["archiveRoot"]>;
    path: string;
    size: number;
    stream: AsyncIterable<Uint8Array>;
}

/** Visit archive files sequentially, keeping each stream open until the receiver returns. */
export type ReplayRecoveryFiles = (
    receive: (entry: RecoveryFileEntry) => Promise<void>,
    signal: AbortSignal,
) => Promise<void>;

export type RecoveryFileSources =
    | readonly (string | null)[]
    | ReplayRecoveryFiles;

interface Options {
    journalDirectory: string;
    roots: readonly RecoveryFileRoot[];
    /** Hash of the caller's database identity, so configuration changes cannot reverse the wrong restore. */
    binding?: string;
    /** The same database binding used by older journals during startup reconciliation. */
    legacyBinding?: string;
}
export interface RecoveryFileTransaction {
    readonly id: string;
    readonly phase: Journal["phase"];
    /** Call only after all writers have stopped and before committing the database transaction. */
    install(signal: AbortSignal): Promise<void>;
    /** Use when the matching database commit marker is absent, including after a process crash. */
    rollback(): Promise<void>;
    /** Use only when the matching database commit marker proves that installation committed. */
    complete(): Promise<void>;
}

/** Compare filesystem objects without trusting paths to continue naming the same entry. */
const identity = (value: Stats): Identity => ({
    ino: String(value.ino),
    dev: String(value.dev),
    directory: value.isDirectory(),
});
const same = (left: Identity | null, right: Identity | null): boolean =>
    left === null
        ? right === null
        : right !== null &&
          left.ino === right.ino &&
          left.dev === right.dev &&
          left.directory === right.directory;

/** Reject links and special files; absence is the only error interpreted as an empty slot. */
const inspect = async (path: string): Promise<Identity | null> => {
    try {
        const info = await lstat(path);
        if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory()))
            throw new Error("Recovery file is not a regular file or directory");
        return identity(info);
    } catch (error) {
        if (
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
        )
            return null;
        throw error;
    }
};

/** Portable top-level names cannot escape the recorded storage root or occupy recovery metadata. */
const validName = (name: string): string => {
    if (
        !name ||
        name === "." ||
        name === ".." ||
        /[\\/:]/.test(name) ||
        [...name].some(
            (character) =>
                character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
        ) ||
        name.length > 255 ||
        name.toLowerCase().startsWith(".stash-restore-") ||
        /[. ]$/.test(name)
    )
        throw new Error("Invalid recovery file name");
    return name;
};
const workspace = (target: string, id: string): string =>
    join(target, `.stash-restore-${id}`);
const entryPath = (
    root: string,
    name: string,
    version: Journal["version"],
): string =>
    join(
        root,
        "entries",
        `${createHash(version === 1 ? "sha256" : "sha512")
            .update(name)
            .digest("hex")}.json`,
    );

/** Use portable case folding so an archive spelling cannot replace a preserved root on Windows. */
const preserved = (names: readonly string[], name: string): boolean =>
    names.includes(name.toLowerCase());

/** Keep data roots disjoint, including external bind mounts, and metadata outside both roots. */
const configuration = (options: Options): Options => {
    const roots = options.roots.map((root) => ({
        target: resolve(root.target),
        archiveRoot: root.archiveRoot,
        preserve: [
            ...new Set(
                (root.preserve ?? [])
                    .map(validName)
                    .map((name) => name.toLowerCase()),
            ),
        ].sort(),
    }));
    const paths = [
        options.journalDirectory,
        ...options.roots.map((root) => root.target),
    ];
    if (
        !roots.length ||
        roots.length > 4 ||
        paths.some(
            (path) =>
                !isAbsolute(path) ||
                resolve(path) === parse(resolve(path)).root,
        )
    )
        throw new Error("Invalid recovery file roots");
    for (const locations of [
        paths.map((path) => resolve(path)),
        paths.map(canonicalServicePath),
    ])
        for (let i = 0; i < locations.length; i++)
            for (let j = i + 1; j < locations.length; j++)
                if (
                    containsPath(locations[i], locations[j]) ||
                    containsPath(locations[j], locations[i])
                )
                    throw new Error("Recovery file roots overlap");
    if (
        (options.binding !== undefined &&
            !/^[a-f0-9]{128}$/.test(options.binding)) ||
        (options.legacyBinding !== undefined &&
            (options.binding === undefined ||
                !/^[a-f0-9]{64}$/.test(options.legacyBinding)))
    )
        throw new Error("Invalid recovery file binding");
    return {
        journalDirectory: resolve(options.journalDirectory),
        roots,
        binding: options.binding,
        legacyBinding: options.legacyBinding,
    };
};

/** Copy only regular archive content, keeping at most one file buffer and checking disk reserve. */
const copyTree = async (
    source: string,
    destination: string,
    signal: AbortSignal,
    budget: { files: number; bytes: number },
): Promise<void> => {
    signal.throwIfAborted();
    const before = await lstat(source);
    if (before.isSymbolicLink() || (!before.isDirectory() && !before.isFile()))
        throw new Error("Recovery source contains an unsupported file");
    if (++budget.files > 100_000)
        throw new Error("Recovery file count exceeds its limit");
    if (before.isDirectory()) {
        await mkdir(destination, { mode: 0o700 });
        for await (const child of await opendir(source))
            await copyTree(
                join(source, validName(child.name)),
                join(destination, child.name),
                signal,
                budget,
            );
        await syncDirectory(destination);
        return;
    }
    budget.bytes += before.size;
    if (budget.bytes > 128 * 1024 ** 3)
        throw new Error("Recovery file size exceeds its limit");
    const available = await statfs(resolve(destination, ".."));
    if (available.bavail * available.bsize < before.size + 64 * 1024 ** 2)
        throw new Error("Insufficient recovery storage space");
    const sourceFile = await open(
        source,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );
    try {
        const actual = await sourceFile.stat();
        if (
            !same(identity(actual), identity(before)) ||
            actual.size !== before.size
        )
            throw new Error("Recovery source changed");
        await pipeline(
            sourceFile.createReadStream({ autoClose: false }),
            createWriteStream(destination, {
                flags: "wx",
                mode: 0o600,
                flush: true,
            }),
            { signal },
        );
        const after = await sourceFile.stat();
        if (
            after.size !== actual.size ||
            after.mtimeMs !== actual.mtimeMs ||
            after.ctimeMs !== actual.ctimeMs
        )
            throw new Error("Recovery source changed");
    } finally {
        await sourceFile.close();
    }
};

/** Write the verified replay directly into each journal-owned destination workspace. */
const writeRecoveryFiles = async (
    replay: ReplayRecoveryFiles,
    roots: readonly RecoveryFileRoot[],
    id: string,
    signal: AbortSignal,
    budget: { files: number; bytes: number },
): Promise<void> => {
    const directories = new Set<string>();
    await replay(async (entry) => {
        signal.throwIfAborted();
        const root = roots.find(
            (candidate) => candidate.archiveRoot === entry.root,
        );
        if (!root) throw new Error("Invalid recovery archive root");

        const [first, ...rest] = entry.path.split("/");
        const topLevel = validName(first);
        if (preserved(root.preserve ?? [], topLevel)) return;

        const segments = [topLevel, ...rest.map(validName)];
        let parent = join(workspace(root.target, id), "new");
        for (const segment of segments.slice(0, -1)) {
            parent = join(parent, segment);
            if (directories.has(parent)) continue;

            // Match the destination filesystem's case rules, as in the directory-based restore path.
            const created = await mkdir(parent, {
                mode: 0o700,
                recursive: true,
            });
            if (created === undefined) {
                if (!(await inspect(parent))?.directory)
                    throw new Error("Invalid recovery destination directory");
            } else if (++budget.files > 100_000)
                throw new Error("Recovery file count exceeds its limit");

            directories.add(parent);
        }
        if (++budget.files > 100_000)
            throw new Error("Recovery file count exceeds its limit");
        if (!Number.isSafeInteger(entry.size) || entry.size < 0)
            throw new Error("Invalid recovery file size");
        budget.bytes += entry.size;
        if (budget.bytes > 128 * 1024 ** 3)
            throw new Error("Recovery file size exceeds its limit");

        const destination = join(parent, segments[segments.length - 1]);
        await writeArchiveFile(entry, destination, signal);
    }, signal);

    // Parents were inserted before children. Sync the new tree from its leaves to the root.
    for (const directory of Array.from(directories).reverse()) {
        signal.throwIfAborted();
        await syncDirectory(directory);
    }
};

/** Check the journal against current configured roots before opening any recorded path. */
const validateJournal = async (
    options: Options,
    journal: Journal,
): Promise<void> => {
    const binding =
        journal.version === 1 ? options.legacyBinding : options.binding;
    if (
        journal.binding === null
            ? options.binding !== undefined
            : journal.binding !== binding
    )
        throw new Error("Recovery database configuration changed");
    if (journal.roots.length !== options.roots.length)
        throw new Error("Recovery file roots changed");
    for (const [index, root] of journal.roots.entries()) {
        const expected = options.roots[index];
        if (
            root.target !== expected.target ||
            JSON.stringify(root.preserve) !==
                JSON.stringify(expected.preserve) ||
            !same(await inspect(root.target), root.identity)
        )
            throw new Error("Recovery file roots changed");
        const work = workspace(root.target, journal.id);
        const actual = await inspect(work);
        if (
            !actual &&
            ["preparing", "committed", "rolled_back"].includes(journal.phase)
        )
            continue;
        if (!actual?.directory)
            throw new Error("Recovery file workspace is unavailable");
        if (root.workspaceIdentity === null) {
            if (journal.phase === "preparing" && !(await readdir(work)).length)
                continue;
            throw new Error("Recovery file workspace identity is unavailable");
        }
        if (!same(actual, root.workspaceIdentity))
            throw new Error("Recovery file workspace identity changed");
        // Cleanup may already have removed internal markers; the durable external identity remains authoritative.
        if (["committed", "rolled_back"].includes(journal.phase)) continue;
        const marker = await readPrivateJson(join(work, "owner.json"));
        if (marker === null && journal.phase === "preparing") continue;
        if (
            !marker ||
            typeof marker !== "object" ||
            !("id" in marker) ||
            marker.id !== journal.id
        )
            throw new Error("Recovery file workspace identity changed");
    }
};

/** Iterate bounded entry records rather than loading a potentially large storage listing into memory. */
async function* entries(
    root: string,
    version: Journal["version"],
): AsyncGenerator<Entry> {
    const filename =
        version === 1 ? /^[a-f0-9]{64}\.json$/ : /^[a-f0-9]{128}\.json$/;
    for await (const file of await opendir(join(root, "entries"))) {
        if (!filename.test(file.name) || !file.isFile())
            throw new Error("Invalid recovery file journal");
        const entry = entrySchema.parse(
            await readPrivateJson(join(root, "entries", file.name)),
        );
        validName(entry.name);
        if (
            entryPath(root, entry.name, version) !==
            join(root, "entries", file.name)
        )
            throw new Error("Invalid recovery file journal");
        yield entry;
    }
}

/** Sync both rename parents so a crash cannot acknowledge a move that was never durable. */
const move = async (source: string, destination: string): Promise<void> => {
    await rename(source, destination);
    await syncDirectory(resolve(source, ".."));
    await syncDirectory(resolve(destination, ".."));
};

/** Resume a prepared file transaction using object identities, not a fragile last-completed-step counter. */
const transaction = (
    options: Options,
    journal: Journal,
): RecoveryFileTransaction => {
    const path = join(options.journalDirectory, "files.json");
    let busy = false;
    const exclusive = async (operation: () => Promise<void>): Promise<void> => {
        if (busy) throw new Error("Recovery file operation is busy");
        busy = true;
        try {
            await operation();
        } finally {
            busy = false;
        }
    };
    /** Only transaction-owned directories are removed, after every root identity is rechecked. */
    const cleanup = async (): Promise<void> => {
        for (const root of journal.roots) {
            const work = workspace(root.target, journal.id);
            await rm(work, { recursive: true, force: true });
            await syncDirectory(root.target);
        }
        await rm(path);
        await syncDirectory(options.journalDirectory);
    };
    return {
        id: journal.id,
        get phase() {
            return journal.phase;
        },
        install: (signal) =>
            exclusive(async () => {
                signal.throwIfAborted();
                if (journal.phase !== "prepared")
                    throw new Error("Recovery files are not prepared");
                await validateJournal(options, journal);
                // Complete validation before the first live rename; an unexpected writer must fail closed.
                for (const root of journal.roots) {
                    signal.throwIfAborted();
                    const work = workspace(root.target, journal.id);
                    for await (const entry of entries(work, journal.version)) {
                        signal.throwIfAborted();
                        if (
                            !same(
                                await inspect(join(root.target, entry.name)),
                                entry.previous,
                            ) ||
                            !same(
                                await inspect(join(work, "new", entry.name)),
                                entry.replacement,
                            )
                        )
                            throw new Error(
                                "Recovery files changed before installation",
                            );
                    }
                    for await (const current of await opendir(root.target)) {
                        signal.throwIfAborted();
                        if (
                            current.name === `.stash-restore-${journal.id}` ||
                            preserved(root.preserve, current.name)
                        )
                            continue;
                        if (
                            (await readPrivateJson(
                                entryPath(work, current.name, journal.version),
                            )) === null
                        )
                            throw new Error(
                                "Recovery files changed before installation",
                            );
                    }
                }
                for (const root of journal.roots) {
                    const work = workspace(root.target, journal.id);
                    for await (const entry of entries(work, journal.version)) {
                        signal.throwIfAborted();
                        if (entry.previous)
                            await move(
                                join(root.target, entry.name),
                                join(work, "old", entry.name),
                            );
                        if (entry.replacement)
                            await move(
                                join(work, "new", entry.name),
                                join(root.target, entry.name),
                            );
                    }
                }
                journal.phase = "installed";
                await writePrivateJson(path, journal);
            }),
        rollback: () =>
            exclusive(async () => {
                await validateJournal(options, journal);
                if (journal.phase === "committed")
                    throw new Error(
                        "Committed recovery files cannot roll back",
                    );
                if (
                    journal.phase !== "preparing" &&
                    journal.phase !== "rolled_back"
                ) {
                    for (const root of journal.roots) {
                        const work = workspace(root.target, journal.id);
                        for await (const entry of entries(
                            work,
                            journal.version,
                        )) {
                            const live = join(root.target, entry.name);
                            const saved = join(work, "old", entry.name);
                            const incoming = join(work, "new", entry.name);
                            let current = await inspect(live);
                            if (
                                entry.replacement &&
                                same(current, entry.replacement)
                            ) {
                                if (await inspect(incoming))
                                    throw new Error(
                                        "Recovery replacement exists twice",
                                    );
                                await move(live, incoming);
                                current = null;
                            }
                            const previous = await inspect(saved);
                            if (previous) {
                                if (!same(previous, entry.previous) || current)
                                    throw new Error(
                                        "Recovery rollback conflicts with live files",
                                    );
                                await move(saved, live);
                            } else if (!same(current, entry.previous)) {
                                throw new Error(
                                    "Recovery rollback cannot find the original file",
                                );
                            }
                        }
                    }
                }
                journal.phase = "rolled_back";
                await writePrivateJson(path, journal);
                await cleanup();
            }),
        complete: () =>
            exclusive(async () => {
                if (
                    journal.phase !== "installed" &&
                    journal.phase !== "committed"
                )
                    throw new Error("Recovery files are not installed");
                await validateJournal(options, journal);
                if (journal.phase === "installed") {
                    for (const root of journal.roots)
                        for await (const entry of entries(
                            workspace(root.target, journal.id),
                            journal.version,
                        ))
                            if (
                                !same(
                                    await inspect(
                                        join(root.target, entry.name),
                                    ),
                                    entry.replacement,
                                )
                            )
                                throw new Error(
                                    "Recovery installation changed before completion",
                                );
                    journal.phase = "committed";
                    await writePrivateJson(path, journal);
                }
                await cleanup();
            }),
    };
};

/** Load only the recorded operation; callers resolve its database commit marker before choosing a direction. */
export const openRecoveryFiles = async (
    input: Options,
): Promise<RecoveryFileTransaction | null> => {
    const options = configuration(input);
    const raw = await readPrivateJson(
        join(options.journalDirectory, "files.json"),
    );
    if (raw === null) return null;
    const journal = journalSchema.parse(raw);
    await validateJournal(options, journal);
    return transaction(options, journal);
};

/**
 * Stage file replacements beside each live root, so bind mounts never require cross-device renames.
 * The durable journal precedes any live change. The caller must serialize this operation and stop
 * writers before installation, then commit its database marker or roll these files back.
 */
export const prepareRecoveryFiles = async (
    input: Options & {
        id: string;
        sources: RecoveryFileSources;
        signal: AbortSignal;
    },
): Promise<RecoveryFileTransaction> => {
    input.signal.throwIfAborted();
    const options = configuration(input);
    const id = operationId.parse(input.id);
    if (
        typeof input.sources !== "function" &&
        (input.sources.length !== options.roots.length ||
            input.sources.some((path) => path !== null && !isAbsolute(path)))
    )
        throw new Error("Invalid recovery file sources");
    if (
        typeof input.sources === "function" &&
        (options.roots.some(
            (root) =>
                root.archiveRoot !== "storage" &&
                root.archiveRoot !== "application",
        ) ||
            new Set(options.roots.map((root) => root.archiveRoot)).size !==
                options.roots.length)
    )
        throw new Error("Invalid recovery archive roots");

    // A restore source must be separate from every live tree and from the transaction journal.
    const journalRoot = canonicalServicePath(options.journalDirectory);
    const operationRoot = join(journalRoot, "operations", id);
    const targets = options.roots.map((root) =>
        canonicalServicePath(root.target),
    );
    const sources =
        typeof input.sources === "function"
            ? input.sources
            : await Promise.all(
                  input.sources.map(async (source) => {
                      if (source === null) return null;
                      if (!(await inspect(source))?.directory)
                          throw new Error("Invalid recovery source directory");
                      const path = await realpath(source);
                      if (
                          targets.some(
                              (target) =>
                                  containsPath(target, path) ||
                                  containsPath(path, target),
                          ) ||
                          containsPath(path, journalRoot) ||
                          // Production extracts into a private candidate inside this operation's directory.
                          (containsPath(journalRoot, path) &&
                              (!containsPath(operationRoot, path) ||
                                  containsPath(path, operationRoot)))
                      )
                          throw new Error(
                              "Recovery file sources overlap managed paths",
                          );

                      return path;
                  }),
              );
    await privateDirectory(options.journalDirectory);
    const path = join(options.journalDirectory, "files.json");
    if ((await readPrivateJson(path)) !== null)
        throw new Error("A recovery file operation already exists");
    const journal: Journal = {
        version: 2,
        id,
        binding: options.binding ?? null,
        phase: "preparing",
        roots: [],
    };
    for (const root of options.roots) {
        input.signal.throwIfAborted();
        await privateDirectory(root.target);
        const targetIdentity = await inspect(root.target);
        if (!targetIdentity?.directory)
            throw new Error("Invalid recovery file root");
        if (await inspect(workspace(root.target, id)))
            throw new Error("Recovery file workspace already exists");
        journal.roots.push({
            target: root.target,
            preserve: [...(root.preserve ?? [])],
            identity: targetIdentity,
            workspaceIdentity: null,
        });
    }
    await writePrivateJson(path, journal);
    try {
        for (const root of journal.roots) {
            input.signal.throwIfAborted();
            const work = workspace(root.target, id);
            await mkdir(work, { mode: 0o700 });
            root.workspaceIdentity = await inspect(work);
            await syncDirectory(root.target);
            // Persist ownership outside the directory before writing any contents that cleanup may partially remove.
            await writePrivateJson(path, journal);
            await writePrivateJson(join(work, "owner.json"), { id });
            for (const name of ["new", "old", "entries"])
                await mkdir(join(work, name), { mode: 0o700 });
            await syncDirectory(work);
            await syncDirectory(root.target);
        }
        const budget = { files: 0, bytes: 0 };
        if (typeof sources === "function")
            await writeRecoveryFiles(
                sources,
                options.roots,
                id,
                input.signal,
                budget,
            );

        for (const [index, root] of journal.roots.entries()) {
            input.signal.throwIfAborted();
            const work = workspace(root.target, id);
            const source =
                typeof sources === "function" ? null : sources[index];
            if (source !== null) {
                if (!(await inspect(source))?.directory)
                    throw new Error("Invalid recovery source directory");
                for await (const file of await opendir(source)) {
                    input.signal.throwIfAborted();
                    validName(file.name);
                    if (preserved(root.preserve, file.name)) continue;
                    await copyTree(
                        join(source, file.name),
                        join(work, "new", file.name),
                        input.signal,
                        budget,
                    );
                }
            }
            const names = new Set(await readdir(join(work, "new")));
            const portableNames = new Map<string, string>();
            for (const name of names) {
                const canonical = name.toLowerCase();
                if (portableNames.has(canonical))
                    throw new Error(
                        "Recovery file names collide across platforms",
                    );
                portableNames.set(canonical, name);
            }
            for await (const file of await opendir(root.target)) {
                input.signal.throwIfAborted();
                if (
                    file.name === `.stash-restore-${id}` ||
                    preserved(root.preserve, file.name)
                )
                    continue;
                const canonical = file.name.toLowerCase();
                const existing = portableNames.get(canonical);
                if (existing !== undefined && existing !== file.name)
                    throw new Error(
                        "Recovery file names collide across platforms",
                    );
                portableNames.set(canonical, file.name);
                names.add(validName(file.name));
                if (names.size > 100_000)
                    throw new Error("Recovery file count exceeds its limit");
            }
            for (const name of names) {
                input.signal.throwIfAborted();
                await writePrivateJson(entryPath(work, name, journal.version), {
                    name,
                    previous: await inspect(join(root.target, name)),
                    replacement: await inspect(join(work, "new", name)),
                } satisfies Entry);
            }
            await syncDirectory(join(work, "new"));
        }
        input.signal.throwIfAborted();
        journal.phase = "prepared";
        await writePrivateJson(path, journal);
        return transaction(options, journal);
    } catch (error) {
        await transaction(options, journal).rollback();
        throw error;
    }
};
