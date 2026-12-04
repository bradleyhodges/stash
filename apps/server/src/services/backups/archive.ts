import { createHash } from "node:crypto";
import { constants, createReadStream, createWriteStream } from "node:fs";
import {
    lstat,
    mkdir,
    open,
    opendir,
    realpath,
    rm,
    statfs,
    unlink,
} from "node:fs/promises";
import {
    basename,
    dirname,
    isAbsolute,
    join,
    relative,
    resolve,
    sep,
} from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";

import { extract, pack } from "tar-stream";

import { encryptArchiveChunks } from "./archive-crypto.js";
import type { DatabaseDumpSource } from "./staged-dump.js";

export interface BackupManifest {
    format: 1;
    createdAt: string;
    appVersion: string;
    sourceCommit: string | null;
    postgresVersion: string;
}

export interface ArchiveLimits {
    maxFiles: number;
    maxFileBytes: number;
    maxTotalBytes: number;
}

const defaultLimits: ArchiveLimits = {
    maxFiles: 100_000,
    maxFileBytes: 64 * 1024 ** 3,
    maxTotalBytes: 128 * 1024 ** 3,
};
const manifestLimit = 16 * 1024;
const storageReserveBytes = 64 * 1024 ** 2;
const storageCheckBytes = 8 * 1024 ** 2;

/** Leave room for other services and filesystem metadata before writing staging data. */
const checkExtractionSpace = async (
    directory: string,
    bytes: number,
): Promise<void> => {
    const { bavail, bsize } = await statfs(directory, { bigint: true });
    if (bavail * bsize < BigInt(bytes + storageReserveBytes))
        throw new Error("Insufficient backup extraction space");
};

function hasControlCharacters(value: string): boolean {
    return [...value].some(
        (character) =>
            character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    );
}

function limitsFor(value: Partial<ArchiveLimits> = {}): ArchiveLimits {
    const limits = { ...defaultLimits, ...value };
    for (const [key, number] of Object.entries(limits)) {
        if (
            !Number.isSafeInteger(number) ||
            number < 1 ||
            number > (key === "maxFiles" ? 1_000_000 : 1024 ** 4)
        )
            throw new Error("Invalid backup archive limit");
    }

    return limits;
}

function parseManifest(value: unknown): BackupManifest {
    if (!value || typeof value !== "object" || Array.isArray(value))
        throw new Error("Invalid backup manifest");
    const data = value as Record<string, unknown>;
    const text = (entry: unknown, maximum = 128): entry is string =>
        typeof entry === "string" &&
        entry.length > 0 &&
        entry.length <= maximum &&
        !hasControlCharacters(entry);
    if (
        Object.keys(data).sort().join(",") !==
            "appVersion,createdAt,format,postgresVersion,sourceCommit" ||
        data.format !== 1 ||
        !text(data.createdAt, 24) ||
        !Number.isFinite(Date.parse(data.createdAt)) ||
        new Date(data.createdAt).toISOString() !== data.createdAt ||
        !text(data.appVersion) ||
        !text(data.postgresVersion) ||
        !(
            data.sourceCommit === null ||
            (typeof data.sourceCommit === "string" &&
                /^[a-f0-9]{7,64}$/.test(data.sourceCommit))
        )
    ) {
        throw new Error("Invalid or unsupported backup manifest");
    }

    return {
        format: 1,
        createdAt: data.createdAt,
        appVersion: data.appVersion,
        sourceCommit: data.sourceCommit,
        postgresVersion: data.postgresVersion,
    };
}

/** Restrict portable archive paths before any path is passed to the filesystem. */
function validPath(name: string): void {
    if (
        Buffer.byteLength(name) > 1024 ||
        /[\\:]/.test(name) ||
        hasControlCharacters(name)
    )
        throw new Error("Invalid backup entry path");
    const parts = name.split("/");
    if (
        parts.length > 64 ||
        parts.some(
            (part) =>
                !part ||
                part === "." ||
                part === ".." ||
                /[. ]$/.test(part) ||
                /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
        )
    )
        throw new Error("Invalid backup entry path");
    if (
        name !== "manifest.json" &&
        name !== "database.dump" &&
        name !== "instance.json" &&
        !(parts.length > 1 && ["storage", "application"].includes(parts[0]))
    )
        throw new Error("Unknown backup entry path");
}

function counter(limits: ArchiveLimits) {
    const names = new Set<string>();
    let total = 0;

    return {
        add(name: string, size: number) {
            validPath(name);
            const portableName = name.toLowerCase();
            if (names.has(portableName))
                throw new Error("Duplicate backup entry path");
            if (
                !Number.isSafeInteger(size) ||
                size < 0 ||
                size > limits.maxFileBytes ||
                names.size >= limits.maxFiles ||
                total + size > limits.maxTotalBytes
            )
                throw new Error("Backup archive limit exceeded");
            names.add(portableName);
            total += size;
        },
        get files() {
            return names.size;
        },
        get bytes() {
            return total;
        },
    };
}

async function* directoryFiles(
    path: string,
    prefix: string,
    visit: () => void,
    signal?: AbortSignal,
    excludeRootEntries: readonly string[] = [],
): AsyncGenerator<{ path: string; name: string }> {
    signal?.throwIfAborted();
    visit();
    validPath(`${prefix}/check`);
    const metadata = await lstat(path);
    if (!metadata.isDirectory() || metadata.isSymbolicLink())
        throw new Error("Backup source directory must not be a link");
    for await (const entry of await opendir(path)) {
        signal?.throwIfAborted();
        // Match portable names before descending so installation-local state is never read.
        if (
            excludeRootEntries.some(
                (name) => name.toLowerCase() === entry.name.toLowerCase(),
            )
        )
            continue;
        const child = join(path, entry.name);
        const name = `${prefix}/${entry.name}`;
        validPath(name);
        if (entry.isDirectory())
            yield* directoryFiles(child, name, visit, signal);
        else if (entry.isFile()) yield { path: child, name };
        else
            throw new Error(
                "Backup sources must be regular files, not links or devices",
            );
    }
}

/** Stream a portable backup into a private file and return the size and digest of its stored bytes. */
export const createArchive = async (options: {
    destination: string;
    manifest: BackupManifest;
    databaseDump: DatabaseDumpSource;
    instanceMetadata?: string | Buffer;
    directories: readonly {
        path: string;
        prefix: "storage" | "application";
        excludeRootEntries?: readonly string[];
    }[];
    limits?: Partial<ArchiveLimits>;
    maxStoredBytes?: number;
    recoveryKey?: Uint8Array;
    signal?: AbortSignal;
}): Promise<{ size: number; sha512: string }> => {
    const manifest = Buffer.from(
        JSON.stringify(parseManifest(options.manifest)),
    );
    const limits = limitsFor(options.limits);
    const counted = counter(limits);
    let visitedDirectories = 0;
    const visit = () => {
        if (++visitedDirectories > limits.maxFiles)
            throw new Error("Backup directory traversal limit exceeded");
    };
    options.signal?.throwIfAborted();
    const destination = join(
        await realpath(dirname(resolve(options.destination))),
        basename(options.destination),
    );
    for (const directory of options.directories) {
        const location = relative(await realpath(directory.path), destination);
        if (
            !isAbsolute(location) &&
            location !== ".." &&
            !location.startsWith(`..${sep}`)
        )
            throw new Error(
                "Backup destination must not be inside a source directory",
            );
    }
    const archive = pack();
    const output = createWriteStream(options.destination, {
        flags: "wx",
        mode: 0o600,
        flush: true,
    });
    let created = false;
    output.once("open", () => {
        created = true;
    });
    // Measure the exact output, including the envelope, before writing bytes past the restore limit.
    const digest = createHash("sha512");
    let size = 0;
    const meter = new Transform({
        transform(chunk: Buffer, _encoding, done) {
            size += chunk.length;
            if (
                options.maxStoredBytes !== undefined &&
                size > options.maxStoredBytes
            )
                return done(
                    new Error(
                        "Backup exceeds the supported restore archive limit",
                    ),
                );
            digest.update(chunk);
            done(null, chunk);
        },
    });
    const protect = (source: AsyncIterable<Buffer>): AsyncIterable<Buffer> =>
        options.recoveryKey
            ? encryptArchiveChunks(source, options.recoveryKey, options.signal)
            : source;
    let pumpError: unknown;
    const pumping = pipeline(
        archive,
        createGzip({ level: 9 }),
        protect,
        meter,
        output,
        { signal: options.signal },
    ).catch((error) => {
        pumpError = error;
    });
    /** Add a bounded in-memory entry without staging its contents as a file. */
    const addBytes = (name: string, bytes: Buffer): Promise<void> => {
        counted.add(name, bytes.length);

        return pipeline(
            Readable.from([bytes]),
            archive.entry({
                name,
                size: bytes.length,
                type: "file",
                mode: 0o600,
            }),
            { signal: options.signal },
        );
    };
    const addFile = async (
        path: string,
        name: string,
        decipher?: Transform,
    ) => {
        options.signal?.throwIfAborted();
        const info = await lstat(path);
        if (!info.isFile() || info.isSymbolicLink())
            throw new Error("Backup sources must be regular files");
        const file = await open(
            path,
            constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
        );
        try {
            const before = await file.stat();
            if (
                !before.isFile() ||
                before.dev !== info.dev ||
                before.ino !== info.ino
            )
                throw new Error("Backup source changed while opening");
            counted.add(name, before.size);
            const contents =
                before.size === 0
                    ? Readable.from([])
                    : file.createReadStream({
                          autoClose: false,
                          start: 0,
                          end: before.size - 1,
                      });
            const entry = archive.entry({
                name,
                size: before.size,
                type: "file",
                mode: 0o600,
            });
            const signal = options.signal;
            if (decipher) await pipeline(contents, decipher, entry, { signal });
            else await pipeline(contents, entry, { signal });
            const after = await file.stat();
            if (
                after.size !== before.size ||
                after.mtimeMs !== before.mtimeMs ||
                after.ctimeMs !== before.ctimeMs
            )
                throw new Error("Backup source changed while reading");
        } finally {
            await file.close();
        }
    };
    try {
        await addBytes("manifest.json", manifest);
        if (typeof options.databaseDump === "string")
            await addFile(options.databaseDump, "database.dump");
        else
            await addFile(
                options.databaseDump.path,
                "database.dump",
                options.databaseDump.decipher,
            );
        if (typeof options.instanceMetadata === "string")
            await addFile(options.instanceMetadata, "instance.json");
        else if (options.instanceMetadata)
            await addBytes("instance.json", options.instanceMetadata);
        for (const directory of options.directories) {
            for await (const file of directoryFiles(
                directory.path,
                directory.prefix,
                visit,
                options.signal,
                directory.excludeRootEntries,
            ))
                await addFile(file.path, file.name);
        }
        archive.finalize();
        await pumping;
        if (pumpError) throw pumpError;

        return { size, sha512: digest.digest("hex") };
    } catch (error) {
        archive.destroy(
            error instanceof Error
                ? error
                : new Error("Backup creation failed"),
        );
        await pumping;
        if (created) {
            try {
                await unlink(options.destination);
            } catch (cleanupError) {
                throw new AggregateError(
                    [error, cleanupError],
                    "Incomplete backup archive could not be removed",
                );
            }
        }
        throw pumpError ?? error;
    }
};

/**
 * Validate and extract into an exclusively created staging directory. The caller
 * may restore only after this resolves; it never modifies application data.
 */
export async function extractArchive(options: {
    source: string | AsyncIterable<Buffer>;
    stagingDirectory: string;
    limits?: Partial<ArchiveLimits>;
    signal?: AbortSignal;
    capture?: Partial<
        Record<
            "database.dump" | "instance.json",
            (stream: AsyncIterable<Uint8Array>, size: number) => Promise<void>
        >
    >;
}): Promise<{ manifest: BackupManifest; files: number; bytes: number }> {
    const limits = limitsFor(options.limits);
    const counted = counter(limits);
    const staging = resolve(options.stagingDirectory);
    options.signal?.throwIfAborted();
    await checkExtractionSpace(dirname(staging), 0);
    await mkdir(staging, { mode: 0o700 });
    const archive = extract();
    let expanded = 0;
    // Includes padding/extended headers, so hostile metadata cannot bypass payload limits.
    const expansionLimit = limits.maxTotalBytes + limits.maxFiles * 8192;
    const bound = new Transform({
        transform(chunk: Buffer, _encoding, done) {
            expanded += chunk.length;
            done(
                expanded > expansionLimit
                    ? new Error("Backup decompression limit exceeded")
                    : null,
                chunk,
            );
        },
    });
    let pumpError: unknown;
    const pumping = pipeline(
        typeof options.source === "string"
            ? createReadStream(options.source)
            : Readable.from(options.source, { objectMode: false }),
        createGunzip(),
        bound,
        archive,
        { signal: options.signal },
    ).catch((error) => {
        pumpError = error;
    });
    let manifest: BackupManifest | undefined;
    let database = false;
    try {
        for await (const entry of archive) {
            const { name, size = 0, type } = entry.header;
            if (type !== "file")
                throw new Error("Backup entries must be regular files");
            counted.add(name, size);
            if (!manifest && name !== "manifest.json")
                throw new Error("Backup manifest must be the first entry");
            if (name === "manifest.json") {
                if (size > manifestLimit)
                    throw new Error("Backup manifest limit exceeded");
                const chunks: Buffer[] = [];
                for await (const chunk of entry) {
                    if (!(chunk instanceof Uint8Array))
                        throw new Error("Invalid archive payload");
                    chunks.push(Buffer.from(chunk));
                }
                manifest = parseManifest(
                    JSON.parse(Buffer.concat(chunks).toString("utf8")),
                );
            } else {
                // Admit the declared file before creating it, then recheck during long writes.
                await checkExtractionSpace(staging, size);
                const target = join(staging, ...name.split("/"));
                /** Recheck free space as a writer consumes the bounded entry. */
                const contents = async function* () {
                    let pending = 0;
                    for await (const chunk of entry) {
                        options.signal?.throwIfAborted();
                        if (!(chunk instanceof Uint8Array))
                            throw new Error("Invalid archive payload");

                        pending += chunk.length;
                        if (pending >= storageCheckBytes) {
                            pending = 0;
                            await checkExtractionSpace(
                                staging,
                                storageCheckBytes,
                            );
                        }
                        yield chunk;
                    }
                };
                const capture =
                    name === "database.dump" || name === "instance.json"
                        ? options.capture?.[name]
                        : undefined;
                if (capture) {
                    await capture(contents(), size);
                } else {
                    await mkdir(dirname(target), {
                        recursive: true,
                        mode: 0o700,
                    });
                    await pipeline(
                        Readable.from(contents(), { objectMode: false }),
                        createWriteStream(target, {
                            flags: "wx",
                            mode: 0o600,
                            flush: true,
                        }),
                        { signal: options.signal },
                    );
                }
                if (name === "database.dump") database = true;
            }
        }
        await pumping;
        if (pumpError) throw pumpError;
        if (!manifest || !database)
            throw new Error("Backup manifest or database dump is missing");

        return { manifest, files: counted.files, bytes: counted.bytes };
    } catch (error) {
        archive.destroy(
            error instanceof Error
                ? error
                : new Error("Backup extraction failed"),
        );
        await pumping;
        try {
            await rm(staging, { recursive: true, force: true });
        } catch (cleanupError) {
            throw new AggregateError(
                [error, cleanupError],
                "Backup staging could not be removed",
            );
        }
        throw error;
    }
}
