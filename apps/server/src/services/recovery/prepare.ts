import { createHash } from "node:crypto";
import { constants } from "node:fs";
import {
    type FileHandle,
    lstat,
    mkdtemp,
    open,
    rm,
    statfs,
    unlink,
} from "node:fs/promises";
import { isAbsolute, join, parse, resolve } from "node:path";
import { MAX_RECOVERY_UPLOAD_BYTES } from "@repo/setup/recovery";

import {
    type BackupManifest,
    meterArchiveFile,
    readArchive,
} from "../backups/archive.js";
import {
    archiveEncryption,
    openAuthenticatedArchive,
} from "../backups/archive-crypto.js";
import {
    type BackupIntegrity,
    type InstanceSecrets,
    instanceSecretsSchema,
    MAX_BACKUP_ARCHIVE_ENTRY_BYTES,
} from "../backups/contracts.js";
import {
    PRIVATE_JSON_LIMIT,
    privateDirectory,
} from "../backups/private-files.js";
import {
    type RecoveryDumpInput,
    type StagedRecoveryDump,
    stageRecoveryDump,
} from "../backups/staged-dump.js";
import type { ReplayRecoveryFiles } from "./files.js";

const reserveBytes = 64 * 1024 ** 2;
const expandedLimit = 128 * 1024 ** 3;

/** Authentication failure does not reveal whether the key or encrypted bytes were incorrect. */
export class RecoveryArchiveKeyError extends Error {
    constructor() {
        super("The recovery key could not authenticate this backup.");
        this.name = "RecoveryArchiveKeyError";
    }
}

interface Options {
    /** A captured upload or verified Pro download; caller retains ownership of this input. */
    source: string;
    /** Dedicated private recovery workspace outside captured application/storage directories. */
    workDirectory: string;
    key?: string;
    expected?: BackupIntegrity;
    signal: AbortSignal;
    validateDump(
        input: RecoveryDumpInput,
        directory: string,
        signal: AbortSignal,
    ): Promise<void>;
    maxArchiveBytes?: number;
    maxExpandedBytes?: number;
}

export interface PreparedRecovery {
    manifest: BackupManifest;
    replayFiles: ReplayRecoveryFiles;
    size: number;
    encryption: BackupIntegrity["encryption"];
    databaseDump: RecoveryDumpInput;
    instanceSecrets: InstanceSecrets;
    dispose(): Promise<void>;
}

async function freeBytes(path: string): Promise<number> {
    const stats = await statfs(path);
    const available = stats.bavail * stats.bsize - reserveBytes;
    if (!Number.isSafeInteger(available) || available < 1)
        throw new Error("Insufficient recovery workspace");

    return available;
}

/** Parse bounded instance metadata without exposing source key material in errors. */
const readInstanceMetadata = async (
    stream: AsyncIterable<Uint8Array>,
    bytes: number,
): Promise<InstanceSecrets> => {
    if (bytes > PRIVATE_JSON_LIMIT)
        throw new Error("Backup metadata limit exceeded");

    const buffer = Buffer.alloc(bytes);
    let offset = 0;
    try {
        for await (const chunk of stream) {
            if (chunk.length > bytes - offset)
                throw new Error("Invalid backup metadata");

            buffer.set(chunk, offset);
            offset += chunk.length;
        }
        if (offset !== bytes) throw new Error("Invalid backup metadata");

        try {
            return instanceSecretsSchema.parse(
                JSON.parse(buffer.toString("utf8")),
            );
        } catch {
            throw new Error("Invalid backup metadata");
        }
    } finally {
        buffer.fill(0);
    }
};

/** Validate a complete independent recovery candidate without modifying live data or the source file. */
export async function prepareRecovery(
    options: Options,
): Promise<PreparedRecovery> {
    const { signal } = options;
    const workDirectory = resolve(options.workDirectory);
    const maxArchive = options.maxArchiveBytes ?? MAX_RECOVERY_UPLOAD_BYTES;
    const maxExpanded = options.maxExpandedBytes ?? expandedLimit;
    if (
        !isAbsolute(options.source) ||
        !isAbsolute(options.workDirectory) ||
        workDirectory === parse(workDirectory).root ||
        maxArchive > MAX_RECOVERY_UPLOAD_BYTES ||
        ![maxArchive, maxExpanded].every(
            (limit) =>
                Number.isSafeInteger(limit) && limit > 0 && limit <= 1024 ** 4,
        )
    )
        throw new Error("Invalid recovery workspace or limits");
    signal.throwIfAborted();
    await privateDirectory(workDirectory);
    const before = await lstat(options.source);
    if (
        !before.isFile() ||
        before.isSymbolicLink() ||
        before.size < 3 ||
        before.size > maxArchive
    )
        throw new Error("Invalid recovery archive");
    if ((await freeBytes(workDirectory)) < before.size)
        throw new Error("Insufficient recovery workspace");
    const staging = await mkdtemp(join(workDirectory, "candidate-"));
    const captured = join(staging, "archive.stashbackup");
    let capturedFile: FileHandle | undefined;
    let databaseDump: StagedRecoveryDump | undefined;
    let instanceSecrets: InstanceSecrets | undefined;

    /** Drop the anonymous captures before removing the recovery workspace. */
    const dispose = async () => {
        const results = await Promise.allSettled([
            databaseDump?.close(),
            capturedFile?.close(),
        ]);
        const failures = results.flatMap((result) =>
            result.status === "rejected" ? [result.reason] : [],
        );
        try {
            await rm(staging, { recursive: true, force: true });
        } catch (error) {
            failures.push(error);
        }
        if (failures.length)
            throw new AggregateError(
                failures,
                "Recovery staging could not be removed",
            );
    };

    try {
        const archive = await open(captured, "wx+", 0o600);
        capturedFile = archive;
        // This descriptor remains private until the last replay and is never reopened by path.
        await unlink(captured);
        const legacyDigest = options.expected?.sha256 !== undefined;
        const digest = createHash(legacyDigest ? "sha256" : "sha512");
        let size = 0;
        const file = await open(
            options.source,
            constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
        );
        try {
            const actual = await file.stat();
            if (
                !actual.isFile() ||
                actual.ino !== before.ino ||
                actual.dev !== before.dev ||
                actual.size !== before.size
            )
                throw new Error("Recovery archive changed");

            /** Hash the exact bounded bytes written to the private copy. */
            const capture = async function* () {
                for await (const chunk of file.createReadStream({
                    autoClose: false,
                    signal,
                })) {
                    size += chunk.length;
                    if (size > before.size)
                        throw new Error("Recovery archive exceeds its limit");
                    digest.update(chunk);
                    yield chunk;
                }
            };
            await archive.writeFile(capture(), { signal });
            const after = await file.stat();
            if (
                size !== before.size ||
                after.size !== before.size ||
                after.mtimeMs !== actual.mtimeMs ||
                after.ctimeMs !== actual.ctimeMs
            )
                throw new Error("Recovery archive changed");
        } finally {
            await file.close();
        }
        const checksum = digest.digest("hex");
        const header = Buffer.alloc(8);
        await archive.read(header, 0, header.length, 0);
        const encryption = archiveEncryption(header) ?? "none";
        if (
            encryption === "none" &&
            !header.subarray(0, 3).equals(Buffer.from([31, 139, 8]))
        )
            throw new Error("Unsupported recovery archive");
        if (
            options.expected &&
            (options.expected.size !== size ||
                (options.expected.sha512 ?? options.expected.sha256) !==
                    checksum ||
                options.expected.encryption !== encryption)
        )
            throw new Error("Recovery archive does not match its metadata");

        let openPayload: (signal?: AbortSignal) => AsyncIterable<Buffer>;
        if (encryption === "none") {
            openPayload = async function* (readSignal?: AbortSignal) {
                yield* archive.createReadStream({
                    start: 0,
                    end: size - 1,
                    autoClose: false,
                    signal: readSignal,
                });
            };
        } else {
            if (!options.key || !/^[a-f0-9]{64}$/i.test(options.key))
                throw new RecoveryArchiveKeyError();

            const key = Buffer.from(options.key, "hex");
            try {
                openPayload = await openAuthenticatedArchive(
                    archive,
                    key,
                    signal,
                );
            } catch (error) {
                if (signal.aborted) throw error;
                throw new RecoveryArchiveKeyError();
            } finally {
                key.fill(0);
            }
        }

        const limits = {
            maxTotalBytes: maxExpanded,
            maxFileBytes: Math.min(maxExpanded, MAX_BACKUP_ARCHIVE_ENTRY_BYTES),
        };
        let hasRecoveryFiles = false;
        const { manifest } = await readArchive(
            { source: openPayload(signal), limits, signal },
            async (entry) => {
                if (entry.name === "database.dump") {
                    databaseDump = await stageRecoveryDump(
                        join(staging, "database.dump"),
                        await meterArchiveFile(entry, staging, signal),
                        signal,
                    );
                } else if (entry.name === "instance.json") {
                    instanceSecrets = await readInstanceMetadata(
                        entry.stream,
                        entry.size,
                    );
                } else hasRecoveryFiles = true;
            },
        );
        if (!databaseDump || !instanceSecrets)
            throw new Error("Backup has missing recovery data");

        await options.validateDump(databaseDump, staging, signal);
        signal.throwIfAborted();
        if (!hasRecoveryFiles) {
            await archive.close();
            capturedFile = undefined;
        }

        /** Decompress the same verified bytes directly into the file transaction's destination writers. */
        const replayFiles: ReplayRecoveryFiles = async (
            receive,
            readSignal,
        ) => {
            readSignal.throwIfAborted();
            if (!hasRecoveryFiles) return;

            await readArchive(
                { source: openPayload(readSignal), limits, signal: readSignal },
                async ({ name, size, stream }) => {
                    const separator = name.indexOf("/");
                    if (separator < 0) return;

                    const root = name.slice(0, separator);
                    if (root !== "storage" && root !== "application")
                        throw new Error("Unknown backup entry path");

                    await receive({
                        root,
                        path: name.slice(separator + 1),
                        size,
                        stream,
                    });
                },
            );
        };

        return {
            manifest,
            replayFiles,
            size,
            encryption,
            databaseDump,
            instanceSecrets,
            dispose,
        };
    } catch (error) {
        try {
            await dispose();
        } catch (cleanup) {
            throw new AggregateError(
                [error, cleanup],
                "Recovery staging could not be removed",
            );
        }
        throw error;
    }
}
