import { createHash } from "node:crypto";
import { constants, createReadStream, createWriteStream } from "node:fs";
import {
    lstat,
    mkdir,
    open,
    opendir,
    realpath,
    rm,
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
import { MAX_BACKUP_ARCHIVE_ENTRY_BYTES } from "./contracts.js";
import {
    BACKUP_STORAGE_CHECK_BYTES,
    backupWriteBudget,
    checkExtractionSpace,
} from "./private-files.js";
import type { DatabaseDumpSource } from "./staged-dump.js";

const MANIFEST_LIMIT_BYTES = 16 * 1024;
const TAR_OVERHEAD_PER_FILE_BYTES = 8_192;
const MAX_CONFIGURED_FILES = 1_000_000;
const MAX_CONFIGURED_BYTES = 1024 ** 4;
const MAX_ENTRY_PATH_BYTES = 1_024;
const MAX_ENTRY_PATH_DEPTH = 64;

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

const DEFAULT_ARCHIVE_LIMITS: ArchiveLimits = {
    maxFiles: 100_000,
    maxFileBytes: MAX_BACKUP_ARCHIVE_ENTRY_BYTES,
    maxTotalBytes: 128 * 1024 ** 3,
};

interface ArchiveCreationOptions {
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
}

/**
 * Stream a portable backup into an exclusively created private file.
 *
 * @param options - The archive sources, format metadata, destination and limits.
 *
 * @returns The size and SHA-512 digest of the exact stored bytes.
 *
 * @throws {Error} If creation fails validation, exceeds its limits or is cancelled.
 */
export const createArchive = async (
    options: ArchiveCreationOptions,
): Promise<{ size: number; sha512: string }> => {
    const manifest = Buffer.from(
        JSON.stringify(parseManifest(options.manifest)),
    );
    const limits = limitsFor(options.limits);
    const counted = counter(limits);
    let visitedDirectories = 0;

    /** Charge directory visits even when they produce no file entries. */
    const visit = (): void => {
        if (++visitedDirectories > limits.maxFiles)
            throw new Error("Backup directory traversal limit exceeded");
    };

    // Resolve parent directories before preventing archives from including their own output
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

    // Own the destination only after exclusive open succeeds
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

    // Account for the final stored bytes, including any encryption envelope
    const digest = createHash("sha512");
    const checkSpace = backupWriteBudget(dirname(destination));
    let size = 0;

    /**
     * Check the recoverable size and disk budget before writing each digest input.
     *
     * @param chunks - The compressed or encrypted output chunks.
     *
     * @returns The original chunks once their writes are admitted.
     */
    const meter = async function* (
        chunks: AsyncIterable<Buffer>,
    ): AsyncGenerator<Buffer> {
        for await (const chunk of chunks) {
            size += chunk.length;
            if (
                options.maxStoredBytes !== undefined &&
                size > options.maxStoredBytes
            )
                throw new Error(
                    "Backup exceeds the supported restore archive limit",
                );

            await checkSpace(chunk.length);
            digest.update(chunk);
            yield chunk;
        }
    };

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

    /**
     * Add a bounded memory entry without creating a staging file.
     *
     * @param name - The portable tar entry name.
     * @param bytes - The complete contents of that entry.
     */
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

    /**
     * Add an owned regular file, verifying its identity and stability.
     *
     * @param path - The private source file path.
     * @param name - The portable tar entry name.
     * @param decipher - The reader for a sealed staging file, when applicable.
     */
    const addFile = async (
        path: string,
        name: string,
        decipher?: Transform,
    ): Promise<void> => {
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

            // Stream only the announced bytes so the tar entry size stays exact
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

            // Reject concurrent modifications rather than publishing an inconsistent backup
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
        // Write the required manifest and native dump before optional data roots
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
        // Drain the failed pipeline before unlinking a destination this call owns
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

export interface ArchiveFile {
    name: string;
    size: number;
    stream: AsyncIterable<Uint8Array>;
}

interface ArchiveInput {
    source: string | AsyncIterable<Uint8Array>;
    limits?: Partial<ArchiveLimits>;
    signal?: AbortSignal;
}

interface ArchiveSummary {
    manifest: BackupManifest;
    files: number;
    bytes: number;
}

/**
 * Parse a bounded tar stream, draining skipped files before advancing.
 *
 * @param options - The compressed input, cancellation signal and archive limits.
 * @param receive - Consumes a validated file entry before the reader advances.
 *
 * @returns The validated manifest and file and byte totals.
 *
 * @throws {Error} If the archive is incomplete, unsupported or over its limits.
 */
export const readArchive = async (
    options: ArchiveInput,
    receive: (file: ArchiveFile) => Promise<void>,
): Promise<ArchiveSummary> => {
    const limits = limitsFor(options.limits);
    const counted = counter(limits);
    options.signal?.throwIfAborted();
    const archive = extract();
    let expanded = 0;

    // Charge padding and extended tar headers against the decompression limit
    const expansionLimit =
        limits.maxTotalBytes + limits.maxFiles * TAR_OVERHEAD_PER_FILE_BYTES;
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
            // Validate the tar header before giving any entry data to the receiver
            const { name, size = 0, type } = entry.header;
            if (type !== "file")
                throw new Error("Backup entries must be regular files");
            counted.add(name, size);
            if (!manifest && name !== "manifest.json")
                throw new Error("Backup manifest must be the first entry");

            /** Validate payload chunks and observe cancellation even while draining skipped data. */
            const contents = async function* (): AsyncGenerator<Uint8Array> {
                for await (const chunk of entry) {
                    options.signal?.throwIfAborted();
                    if (!(chunk instanceof Uint8Array))
                        throw new Error("Invalid archive payload");
                    yield chunk;
                }
            };

            const stream = contents();
            if (name === "manifest.json") {
                if (size > MANIFEST_LIMIT_BYTES)
                    throw new Error("Backup manifest limit exceeded");
                const chunks: Buffer[] = [];
                for await (const chunk of stream)
                    chunks.push(Buffer.from(chunk));
                manifest = parseManifest(
                    JSON.parse(Buffer.concat(chunks).toString("utf8")),
                );
            } else {
                await receive({ name, size, stream });

                // Finish the current entry even when the receiver only needed its metadata
                for await (const _chunk of stream) {
                    // Consume remaining entry bytes without retaining them
                }

                if (name === "database.dump") database = true;
            }
        }

        // A complete tar stream must contain both the manifest and the database dump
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
        throw error;
    }
};

/**
 * Check that a streamed entry fits its declared length and destination budget.
 *
 * @param file - The validated entry's size and contents.
 * @param directory - The destination filesystem.
 * @param signal - Cancels the entry read and metering.
 *
 * @returns A stream that validates the byte count and regularly checks free space.
 */
export const meterArchiveFile = async (
    file: Pick<ArchiveFile, "size" | "stream">,
    directory: string,
    signal?: AbortSignal,
): Promise<AsyncIterable<Uint8Array>> => {
    signal?.throwIfAborted();
    await checkExtractionSpace(directory, file.size);

    return (async function* (): AsyncGenerator<Uint8Array> {
        let written = 0;
        let pending = 0;
        for await (const chunk of file.stream) {
            signal?.throwIfAborted();
            written += chunk.length;
            if (written > file.size)
                throw new Error("Backup file size changed");

            pending += chunk.length;
            if (pending >= BACKUP_STORAGE_CHECK_BYTES) {
                pending = 0;
                await checkExtractionSpace(
                    directory,
                    BACKUP_STORAGE_CHECK_BYTES,
                );
            }
            yield chunk;
        }

        if (written !== file.size) throw new Error("Backup file size changed");
    })();
};

/**
 * Write a regular archive entry into an already private directory.
 *
 * @param file - The validated entry's size and contents.
 * @param destination - The exclusive path below the extraction root.
 * @param signal - Cancels the read and write pipeline.
 */
export const writeArchiveFile = async (
    file: Pick<ArchiveFile, "size" | "stream">,
    destination: string,
    signal?: AbortSignal,
): Promise<void> => {
    const source = await meterArchiveFile(file, dirname(destination), signal);
    await pipeline(
        Readable.from(source, { objectMode: false }),
        createWriteStream(destination, {
            flags: "wx",
            mode: 0o600,
            flush: true,
        }),
        { signal },
    );
};

/**
 * Validate and extract an archive into an exclusively created staging directory.
 *
 * @param options - The compressed source, extraction limits and private destination.
 *
 * @returns The validated manifest and extraction totals.
 *
 * @throws {Error} If creation or extraction fails or is cancelled.
 */
export const extractArchive = async (
    options: ArchiveInput & { stagingDirectory: string },
): Promise<ArchiveSummary> => {
    const staging = resolve(options.stagingDirectory);
    options.signal?.throwIfAborted();
    await checkExtractionSpace(dirname(staging), 0);
    await mkdir(staging, { mode: 0o700 });

    try {
        return await readArchive(options, async (file) => {
            // Join only names already validated as portable tar paths
            const target = join(staging, ...file.name.split("/"));
            await mkdir(dirname(target), { recursive: true, mode: 0o700 });
            await writeArchiveFile(file, target, options.signal);
        });
    } catch (error) {
        // Remove the staging directory this invocation created on failed extraction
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
};

const hasControlCharacters = (value: string): boolean =>
    [...value].some(
        (character) =>
            character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    );

/**
 * Apply optional archive limits without allowing unbounded traversal or expansion.
 *
 * @param value - Overrides supplied by the archive owner.
 *
 * @returns Validated limits for counting paths and bytes.
 *
 * @throws {Error} If any limit is outside its supported range.
 */
const limitsFor = (value: Partial<ArchiveLimits> = {}): ArchiveLimits => {
    const limits = { ...DEFAULT_ARCHIVE_LIMITS, ...value };

    for (const [key, number] of Object.entries(limits)) {
        if (
            !Number.isSafeInteger(number) ||
            number < 1 ||
            number >
                (key === "maxFiles"
                    ? MAX_CONFIGURED_FILES
                    : MAX_CONFIGURED_BYTES)
        )
            throw new Error("Invalid backup archive limit");
    }

    return limits;
};

/**
 * Validate the supported portable manifest before publishing or extracting it.
 *
 * @param value - Untrusted manifest data from the caller or archive.
 *
 * @returns The canonical manifest fields.
 *
 * @throws {Error} If any field, timestamp or format is unsupported.
 */
const parseManifest = (value: unknown): BackupManifest => {
    if (!value || typeof value !== "object" || Array.isArray(value))
        throw new Error("Invalid backup manifest");
    const data = value as Record<string, unknown>;

    const text = (entry: unknown, maximum: number = 128): entry is string =>
        typeof entry === "string" &&
        entry.length > 0 &&
        entry.length <= maximum &&
        !hasControlCharacters(entry);

    // Require the exact field set and a canonical timestamp before accepting metadata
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
    )
        throw new Error("Invalid or unsupported backup manifest");

    return {
        format: 1,
        createdAt: data.createdAt,
        appVersion: data.appVersion,
        sourceCommit: data.sourceCommit,
        postgresVersion: data.postgresVersion,
    };
};

/**
 * Restrict entries to portable paths under the supported archive roots.
 *
 * @param name - The tar entry name supplied by creation or extraction.
 *
 * @throws {Error} If the name is nonportable or outside a supported root.
 */
const validPath = (name: string): void => {
    if (
        Buffer.byteLength(name) > MAX_ENTRY_PATH_BYTES ||
        /[\\:]/.test(name) ||
        hasControlCharacters(name)
    )
        throw new Error("Invalid backup entry path");

    // Reject traversal and names that alias special paths on Windows
    const parts = name.split("/");
    if (
        parts.length > MAX_ENTRY_PATH_DEPTH ||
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

    // Root-level files and directory prefixes are part of the portable format
    if (
        name !== "manifest.json" &&
        name !== "database.dump" &&
        name !== "instance.json" &&
        !(parts.length > 1 && ["storage", "application"].includes(parts[0]))
    )
        throw new Error("Unknown backup entry path");
};

interface ArchiveCounter {
    add: (name: string, size: number) => void;
    readonly files: number;
    readonly bytes: number;
}

/**
 * Count entries and enforce cumulative limits and portable path uniqueness.
 *
 * @param limits - Validated file count and byte limits.
 *
 * @returns The entry validator and cumulative counts.
 */
const counter = (limits: ArchiveLimits): ArchiveCounter => {
    const names = new Set<string>();
    let total = 0;

    return {
        add: (name: string, size: number): void => {
            validPath(name);

            // Treat case variants as duplicates so archives restore on case-insensitive filesystems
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
        get files(): number {
            return names.size;
        },
        get bytes(): number {
            return total;
        },
    };
};

/**
 * Traverse a captured root lazily, yielding only portable regular files.
 *
 * @param path - The directory being traversed.
 * @param prefix - Its path inside the archive.
 * @param visit - Charges visiting this directory against the traversal limit.
 * @param signal - Cancels traversal before descending or yielding another file.
 * @param excludeRootEntries - Installation-local top-level entries to omit.
 *
 * @returns An iterator of source paths and corresponding archive names.
 */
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
        // Exclude installation-local state before descending into the path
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
