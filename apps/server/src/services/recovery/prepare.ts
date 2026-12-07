import { constants, type Stats } from "node:fs";
import { lstat, mkdtemp, open, rm, statfs } from "node:fs/promises";
import { isAbsolute, join, parse, resolve } from "node:path";
import { MAX_RECOVERY_UPLOAD_BYTES } from "@repo/setup/recovery";
import {
    type BackupManifest,
    meterArchiveFile,
    readArchive,
} from "../backups/archive.js";
import { openAuthenticatedArchive } from "../backups/archive-crypto.js";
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
    type StagedRecoveryInput,
    stageRecoveryInput,
} from "../backups/staged-dump.js";
import {
    type CapturedRecoveryArchive,
    captureRecoveryArchive,
} from "./capture.js";
import type { ReplayRecoveryFiles } from "./files.js";

const WORKSPACE_RESERVE_BYTES = 64 * 1024 ** 2;
const DEFAULT_EXPANDED_LIMIT_BYTES = 128 * 1024 ** 3;
const MAX_CONFIGURED_LIMIT_BYTES = 1024 ** 4;

/** Authentication failure does not reveal whether the key or encrypted bytes were incorrect. */
export class RecoveryArchiveKeyError extends Error {
    constructor() {
        super("The recovery key could not authenticate this backup.");
        this.name = "RecoveryArchiveKeyError";
    }
}

interface PrepareRecoveryOptions {
    /** A captured upload or verified Pro download; caller retains ownership of this input. */
    source: string | CapturedRecoveryArchive;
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

/**
 * Validate a complete archive and prepare independent recovery input for promotion.
 *
 * @param options - The caller-owned archive, private workspace and validation controls.
 *
 * @returns A staged native dump, replayable verified files and explicit cleanup.
 *
 * @throws {Error} If archive validation, authentication or staging fails.
 */
export const prepareRecovery = async (
    options: PrepareRecoveryOptions,
): Promise<PreparedRecovery> => {
    const { signal, source } = options;
    const workDirectory = resolve(options.workDirectory);
    const maxArchive = options.maxArchiveBytes ?? MAX_RECOVERY_UPLOAD_BYTES;
    const maxExpanded =
        options.maxExpandedBytes ?? DEFAULT_EXPANDED_LIMIT_BYTES;

    // Bound both compressed input and extracted files before creating candidate staging
    if (
        (typeof source === "string" && !isAbsolute(source)) ||
        !isAbsolute(options.workDirectory) ||
        workDirectory === parse(workDirectory).root ||
        maxArchive > MAX_RECOVERY_UPLOAD_BYTES ||
        ![maxArchive, maxExpanded].every(
            (limit) =>
                Number.isSafeInteger(limit) &&
                limit > 0 &&
                limit <= MAX_CONFIGURED_LIMIT_BYTES,
        )
    )
        throw new Error("Invalid recovery workspace or limits");
    signal.throwIfAborted();
    await privateDirectory(workDirectory);

    const before = typeof source === "string" ? await lstat(source) : undefined;
    const sourceSize =
        typeof source === "string" ? (before?.size ?? 0) : source.size;
    if (
        (before && (!before.isFile() || before.isSymbolicLink())) ||
        sourceSize < 3 ||
        sourceSize > maxArchive
    )
        throw new Error("Invalid recovery archive");
    if (before && (await freeBytes(workDirectory)) < before.size)
        throw new Error("Insufficient recovery workspace");

    const staging = await mkdtemp(join(workDirectory, "candidate-"));
    let ownedCapture: CapturedRecoveryArchive | undefined;
    let databaseDump: StagedRecoveryInput | undefined;
    let instanceSecrets: InstanceSecrets | undefined;

    /** Drop the anonymous captures before removing the recovery workspace. */
    const dispose = async (): Promise<void> => {
        const results = await Promise.allSettled([
            databaseDump?.close(),
            ownedCapture?.close(),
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
        // Capture file paths once so later passes cannot reopen a substituted source
        const legacyDigest = options.expected?.sha256 !== undefined;
        if (typeof source === "string" && before)
            ownedCapture = await captureFile(
                source,
                before,
                join(staging, "archive.stashbackup"),
                signal,
                legacyDigest,
            );

        const archive = typeof source === "string" ? ownedCapture : source;
        if (!archive) throw new Error("Invalid recovery archive");

        // Compare the captured bytes with any trusted backup record before opening the payload
        const { size, hash, checksum, encryption } = archive;
        if (encryption === "none" && !archive.gzip)
            throw new Error("Unsupported recovery archive");
        if (
            options.expected &&
            (options.expected.size !== size ||
                hash !== (legacyDigest ? "sha256" : "sha512") ||
                (options.expected.sha512 ?? options.expected.sha256) !==
                    checksum ||
                options.expected.encryption !== encryption)
        )
            throw new Error("Recovery archive does not match its metadata");

        // Authenticate the encrypted envelope completely before parsing any compressed entries
        let openPayload: (signal?: AbortSignal) => AsyncIterable<Buffer>;
        if (encryption === "none") {
            openPayload = archive.stream;
        } else {
            if (!options.key || !/^[a-f0-9]{64}$/i.test(options.key))
                throw new RecoveryArchiveKeyError();

            const key = Buffer.from(options.key, "hex");
            try {
                openPayload = await openAuthenticatedArchive(
                    archive.file,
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

        // Stage only the native dump and metadata during validation, deferring file replay
        const limits = {
            maxTotalBytes: maxExpanded,
            maxFileBytes: Math.min(maxExpanded, MAX_BACKUP_ARCHIVE_ENTRY_BYTES),
        };
        let hasRecoveryFiles = false;
        const { manifest } = await readArchive(
            { source: openPayload(signal), limits, signal },
            async (entry) => {
                if (entry.name === "database.dump") {
                    databaseDump = await stageRecoveryInput(
                        join(staging, "database.dump"),
                        await meterArchiveFile(entry, staging, signal),
                        signal,
                        "database",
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

        if (!hasRecoveryFiles && ownedCapture) {
            await ownedCapture.close();
            ownedCapture = undefined;
        }

        /**
         * Replay the same verified bytes into the file transaction's destination writers.
         *
         * @param receive - Consumes one validated storage or application file.
         * @param readSignal - Cancels the replay independently of capture.
         */
        const replayFiles: ReplayRecoveryFiles = async (
            receive,
            readSignal,
        ): Promise<void> => {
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
};

/** Calculate safe, usable workspace bytes above the recovery reserve. */
const freeBytes = async (path: string): Promise<number> => {
    const stats = await statfs(path);
    const available = stats.bavail * stats.bsize - WORKSPACE_RESERVE_BYTES;
    if (!Number.isSafeInteger(available) || available < 1)
        throw new Error("Insufficient recovery workspace");

    return available;
};

/**
 * Parse bounded metadata without retaining or exposing unvalidated key material.
 *
 * @param stream - The validated metadata entry's contents.
 * @param bytes - The exact declared size of the entry.
 *
 * @returns The source instance metadata required to rekey restored credentials.
 */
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

/**
 * Pin a caller-owned file while capturing an independent bounded copy.
 *
 * @param source - The caller's archive path.
 * @param before - The source identity observed before opening the file.
 * @param path - The new private capture destination.
 * @param signal - Cancellation for the descriptor and capture.
 * @param legacyDigest - Whether the expected metadata uses the old SHA-256 digest.
 *
 * @returns The independently owned capture.
 */
const captureFile = async (
    source: string,
    before: Stats,
    path: string,
    signal: AbortSignal,
    legacyDigest: boolean,
): Promise<CapturedRecoveryArchive> => {
    const file = await open(
        source,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );
    let capture: CapturedRecoveryArchive | undefined;
    try {
        try {
            // Verify the descriptor matches the original regular file before reading
            const actual = await file.stat();
            if (
                !actual.isFile() ||
                actual.ino !== before.ino ||
                actual.dev !== before.dev ||
                actual.size !== before.size
            )
                throw new Error("Recovery archive changed");

            capture = await captureRecoveryArchive({
                stream: file.createReadStream({ autoClose: false, signal }),
                path,
                size: actual.size,
                hash: legacyDigest ? "sha256" : "sha512",
                signal,
            });

            // Reject a capture if its source changed while copying
            const after = await file.stat();
            if (
                after.size !== actual.size ||
                after.mtimeMs !== actual.mtimeMs ||
                after.ctimeMs !== actual.ctimeMs
            )
                throw new Error("Recovery archive changed");
        } finally {
            await file.close();
        }

        return capture;
    } catch (error) {
        await capture?.close();
        throw error;
    }
};
