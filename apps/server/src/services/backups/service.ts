import { createHash, randomBytes, randomUUID } from "node:crypto";
import { constants, type ReadStream } from "node:fs";
import {
    type FileHandle,
    lstat,
    mkdtemp,
    open,
    opendir,
    readdir,
    rename,
    rm,
    unlink,
} from "node:fs/promises";
import { isAbsolute, join, parse, resolve } from "node:path";
import type { Writable } from "node:stream";
import {
    type LogDetails,
    safeErrorDetails,
    safeLogDetails,
} from "@repo/observability/log-record";
import { coreApplicationLogger } from "@repo/observability/server";
import { MAX_RECOVERY_UPLOAD_BYTES } from "@repo/setup/recovery";
import {
    PQ_BACKUP_ENCRYPTION,
    recoveryKeyFile,
} from "@repo/shared/backup-integrity.ts";
import {
    canonicalServicePath,
    containsPath,
    PRO_STATE_DIRECTORY,
} from "../paths.js";
import { createPrivateStateCodec } from "../private-state-crypto.js";
import { ProError } from "../pro/errors.js";
import { type PreparedRecovery, prepareRecovery } from "../recovery/prepare.js";
import { type BackupManifest, createArchive } from "./archive.js";
import {
    type BackupRecord,
    type BackupResult,
    type BackupSettings,
    backupId,
    backupSchema,
    instanceSecretsSchema,
    type RecoveryKey,
    settingsPatchSchema,
    settingsSchema,
} from "./contracts.js";
import { BackupError } from "./errors.js";
import {
    privateDirectory,
    readPrivateJson,
    syncDirectory,
    withBackupLock,
    writePrivateJson,
} from "./private-files.js";
import { type RecoveryDumpInput, stageDatabaseDump } from "./staged-dump.js";

const MAX_DIRECTORY_ENTRIES = 1_000;
const LOCAL_BACKUP_RETENTION = 5;
const RECOVERY_KEY_BYTES = 32;

const DEFAULT_SETTINGS: BackupSettings = {
    version: 1,
    revision: 1,
    encryption: true,
    remote: false,
};

const MISSING_RECOVERY_KEY = Symbol("missing recovery key");

export interface BackupServiceOptions {
    /** Dedicated /data/backups; never a directory included in archive input. */
    directory: string;
    storageDirectory: string;
    applicationDirectory: string;
    /** Captured inside the archive so encrypted database credentials remain recoverable. */
    encryptionKey: () => string;
    manifest: (
        signal: AbortSignal,
    ) => Promise<Omit<BackupManifest, "format" | "createdAt">>;
    /** Pause mutations and other jobs until the database dump and file capture complete. */
    snapshot: <T>(
        operation: (captureSignal: AbortSignal) => Promise<T>,
        signal: AbortSignal,
        context: { runId?: string },
    ) => Promise<T>;
    /** Stream the native dump into the service-owned staging writer. */
    dump: (
        output: Writable,
        workingDirectory: string,
        signal: AbortSignal,
    ) => Promise<void>;
    validateDump: (
        input: RecoveryDumpInput,
        workingDirectory: string,
        signal: AbortSignal,
    ) => Promise<void>;
    upload?: (
        backup: BackupRecord,
        path: string,
        signal: AbortSignal,
    ) => Promise<void>;
    clock?: () => number;
    /** Internal stricter ceiling for final archive bytes; never raises the supported restore limit. */
    maxArchiveBytes?: number;
    /** Environment-managed values remain authoritative, including false. */
    overrides?: Partial<Pick<BackupSettings, "encryption" | "remote">>;
    /** Receives bounded administrator diagnostics without changing backup results. */
    reportFailure?: (details: LogDetails) => void;
}

interface BackupSettingsStatus extends BackupSettings {
    environmentKeys: string[];
    recoveryKeyId: string | null;
    recoveryKeyUnavailable: boolean;
}

type BackupCreationResult = Omit<BackupResult, "warnings"> & {
    warnings: BackupResult["warnings"][number][];
};

interface BackupDownload {
    metadata: BackupRecord;
    stream: ReadStream;
    filename: string;
}

type PreparedBackup = Pick<
    PreparedRecovery,
    "replayFiles" | "manifest" | "databaseDump" | "instanceSecrets"
>;

interface BackupService {
    initialize: (signal: AbortSignal) => Promise<void>;
    settings: () => Promise<BackupSettingsStatus>;
    list: () => Promise<BackupRecord[]>;
    updateSettings: (
        revision: number,
        patch: unknown,
        signal?: AbortSignal,
    ) => Promise<BackupSettings>;
    recoveryKey: (signal?: AbortSignal) => Promise<RecoveryKey>;
    create: (
        signal?: AbortSignal,
        context?: { runId?: string },
    ) => Promise<BackupCreationResult>;
    download: (id: string) => Promise<BackupDownload>;
    withPreparedRestore: <T>(
        id: string,
        key: string | undefined,
        operation: (archive: PreparedBackup, signal: AbortSignal) => Promise<T>,
        signal?: AbortSignal,
    ) => Promise<T>;
    close: () => Promise<void>;
}

/**
 * Create the local backup service used by core routes and scheduled jobs.
 *
 * @param options - Storage roots and injected capture, restore and upload operations.
 *
 * @returns Operations sharing an exclusive writer lock and shutdown lifecycle.
 *
 * @throws {Error} If the service paths or archive limits are invalid.
 */
export const createBackupService = (
    options: BackupServiceOptions,
): BackupService => {
    const roots = [
        options.directory,
        options.storageDirectory,
        options.applicationDirectory,
    ];
    if (roots.some((path) => !isAbsolute(path)))
        throw new Error("Backup paths must be absolute");

    /** Refuse overlap before any service operation can create or remove staging files. */
    const assertSeparateDirectories = (): void => {
        const paths = roots.map((path) => resolve(path));
        for (const directories of [paths, paths.map(canonicalServicePath)]) {
            if (
                directories.some(
                    (path, index) =>
                        path === parse(path).root ||
                        directories
                            .slice(index + 1)
                            .some(
                                (other) =>
                                    containsPath(path, other) ||
                                    containsPath(other, path),
                            ),
                )
            )
                throw new Error(
                    "Backup and archive input directories must be separate",
                );
        }
    };

    assertSeparateDirectories();

    const clock = options.clock ?? Date.now;

    /**
     * Publish bounded diagnostics for an administrator-facing warning or failure.
     *
     * @param error - The original failure.
     * @param stage - The backup phase that failed.
     * @param backupId - The operation's planned or published archive ID.
     * @param runId - The scheduler run, when present.
     * @param localAvailable - Whether this run already published a downloadable archive.
     */
    const reportFailure = (
        error: unknown,
        stage: string,
        backupId: string,
        runId: string | undefined,
        localAvailable: boolean,
    ): void => {
        const details = safeLogDetails({
            ...safeErrorDetails(error),
            operation: `backup.${stage}`,
            source: "core.backups",
            context: {
                backupId,
                runId,
                stage,
                attempt: 1,
                retryScheduled: false,
                localAvailable,
                fallback: localAvailable ? "local_backup" : "previous_backups",
            },
        });

        if (options.reportFailure) options.reportFailure(details);
        else if (localAvailable)
            coreApplicationLogger().warn("backup.failed", details);
        else coreApplicationLogger().error("backup.failed", details);
    };

    const maxArchiveBytes =
        options.maxArchiveBytes ?? MAX_RECOVERY_UPLOAD_BYTES;
    if (
        !Number.isSafeInteger(maxArchiveBytes) ||
        maxArchiveBytes < 1 ||
        maxArchiveBytes > MAX_RECOVERY_UPLOAD_BYTES
    )
        throw new Error("Invalid backup archive limit");

    // Resolve private paths and inject deployment settings before accepting operations
    const overrides = settingsPatchSchema.parse(options.overrides ?? {});
    const archives = join(options.directory, "archives");
    const work = join(options.directory, "work");
    const settingsPath = join(options.directory, "settings.json");
    const keyPath = join(options.directory, "recovery.json");
    const keyCodec = createPrivateStateCodec(
        options.encryptionKey,
        "stash:backups:recovery-key",
    );
    const stopping = new AbortController();
    const operations = new Set<Promise<unknown>>();
    const streams = new Set<ReadStream>();

    /** Ensure only the service controls the backup, published archive and work directories. */
    const initialize = async (): Promise<void> => {
        await privateDirectory(options.directory);
        await privateDirectory(archives);
        await privateDirectory(work);
    };

    /**
     * Track cancellable work so shutdown can drain it before returning.
     *
     * @param operation - The service operation to execute.
     * @param signal - Optional caller cancellation.
     *
     * @returns The result or failure of the tracked operation.
     */
    const run = <T>(
        operation: (signal: AbortSignal) => Promise<T>,
        signal?: AbortSignal,
    ): Promise<T> => {
        const combined = AbortSignal.any([
            stopping.signal,
            ...(signal ? [signal] : []),
        ]);
        const pending = Promise.resolve().then(() => {
            combined.throwIfAborted();

            // Recheck roots because the filesystem may have changed since startup
            assertSeparateDirectories();

            return operation(combined);
        });

        // Observe the original promise separately so bookkeeping never creates an unhandled rejection
        operations.add(pending);
        void pending.finally(() => operations.delete(pending)).catch(() => {});

        return pending;
    };

    /** Load persisted settings before applying any environment overrides. */
    const storedSettings = async (): Promise<BackupSettings> => {
        await initialize();

        return settingsSchema.parse(
            (await readPrivateJson(settingsPath)) ?? DEFAULT_SETTINGS,
        );
    };

    const settings = async (): Promise<BackupSettings> => ({
        ...(await storedSettings()),
        ...overrides,
    });

    /**
     * Verify the saved key still matches the identifier attached to existing backups.
     *
     * @param value - The untrusted contents of a saved key.
     *
     * @returns The validated key and its stable identifier.
     */
    const parseKey = (value: unknown): RecoveryKey => {
        const key = recoveryKeyFile.parse(value);
        const material = Buffer.from(key.key, "hex");
        try {
            if (recoveryKeyId(material, key.version) !== key.id)
                throw new Error("Backup recovery key is invalid");
        } finally {
            material.fill(0);
        }

        return key;
    };

    const sealKey = (key: RecoveryKey, signal: AbortSignal): Promise<void> =>
        writePrivateJson(keyPath, keyCodec.seal(key), signal);

    /**
     * Load and verify the saved key, resealing legacy plaintext only under the writer lock.
     *
     * @param locked - The writer's cancellation signal when migration is allowed.
     *
     * @returns The verified key or null when none was saved.
     *
     * @throws {BackupError} If the saved key cannot be read.
     */
    const readKey = async (
        locked?: AbortSignal,
    ): Promise<RecoveryKey | null> => {
        try {
            const raw = await readPrivateJson(keyPath, MISSING_RECOVERY_KEY);
            if (raw === MISSING_RECOVERY_KEY) return null;
            if (typeof raw === "string") return parseKey(keyCodec.open(raw));

            const key = parseKey(raw);
            if (locked) await sealKey(key, locked);

            return key;
        } catch {
            locked?.throwIfAborted();

            // Return a fixed error because parsing and decryption can expose recovery material
            throw new BackupError("recovery_key_unavailable");
        }
    };

    /**
     * Protect a legacy plaintext key at startup and leave unreadable records available for repair.
     *
     * @param signal - The active writer lock's cancellation signal.
     */
    const upgradeRecoveryKey = async (signal: AbortSignal): Promise<void> => {
        try {
            const raw = await readPrivateJson(keyPath, MISSING_RECOVERY_KEY);
            if (raw !== MISSING_RECOVERY_KEY && typeof raw !== "string")
                await sealKey(parseKey(raw), signal);
        } catch {
            signal.throwIfAborted();

            // Keep the original record and log only a fixed warning without key bytes
            const details: LogDetails = {
                source: "core.backups",
                operation: "backup.upgrade_recovery_key",
                code: "recovery_key_upgrade_failed",
            };
            if (options.reportFailure) options.reportFailure(details);
            else coreApplicationLogger().warn("backup.failed", details);
        }
    };

    /**
     * Read one published backup's metadata through its verified directory.
     *
     * @param id - The externally supplied backup identifier.
     *
     * @returns The metadata associated with that exact directory name.
     */
    const record = async (id: string): Promise<BackupRecord> => {
        backupId.parse(id);

        const directory = join(archives, id);
        const info = await lstat(directory).catch((error: unknown) => {
            if (
                error instanceof Error &&
                "code" in error &&
                error.code === "ENOENT"
            )
                throw new BackupError("not_found");

            throw error;
        });
        if (!info.isDirectory() || info.isSymbolicLink())
            throw new Error("Invalid backup directory");

        const item = backupSchema.parse(
            await readPrivateJson(join(directory, "metadata.json")),
        );
        if (item.id !== id) throw new Error("Invalid backup metadata");

        return item;
    };

    /** Read records newest first by publication sequence, independent of wall-clock jumps. */
    const list = async (): Promise<BackupRecord[]> => {
        await initialize();
        const entries = await readdir(archives, { withFileTypes: true });
        if (entries.length > MAX_DIRECTORY_ENTRIES)
            throw new Error("Backup directory contains too many entries");

        const result: BackupRecord[] = [];
        for (const entry of entries) {
            if (!backupId.safeParse(entry.name).success) continue;
            result.push(await record(entry.name));
        }

        return result.sort(
            (a, b) => b.sequence - a.sequence || b.id.localeCompare(a.id),
        );
    };

    const pathFor = (id: string): string =>
        join(archives, backupId.parse(id), "archive.stash");

    /**
     * Remove an owned staging directory while retaining any original failure.
     *
     * @param directory - The operation's private temporary directory.
     * @param originalError - A prior operation failure to include if cleanup also fails.
     */
    const removeWorking = async (
        directory: string,
        originalError?: unknown,
    ): Promise<void> => {
        try {
            await rm(directory, { recursive: true, force: true });
        } catch (error) {
            throw new AggregateError(
                [...(originalError ? [originalError] : []), error],
                "Backup staging could not be removed",
            );
        }
    };

    /**
     * Remove private staging left by interrupted work while holding the writer lock.
     *
     * @param signal - Cancels cleanup if ownership is lost or the caller stops.
     */
    const cleanAbandonedWork = async (signal: AbortSignal): Promise<void> => {
        // Both creators and prepared restore consumers retain the lock while they own staging
        let visited = 0;
        for await (const entry of await opendir(work)) {
            signal.throwIfAborted();
            if (++visited > MAX_DIRECTORY_ENTRIES)
                throw new Error(
                    "Backup work directory contains too many entries",
                );
            if (!/^(?:create|restore)-[A-Za-z0-9]{6}$/.test(entry.name))
                continue;
            if (!entry.isDirectory() || entry.isSymbolicLink())
                throw new Error("Invalid backup staging directory");
            await removeWorking(join(work, entry.name));
        }
    };

    return {
        /** Prepare private directories and clean abandoned work before accepting writes. */
        initialize: (signal: AbortSignal) =>
            run(
                (combined) =>
                    withBackupLock(
                        options.directory,
                        combined,
                        async (locked) => {
                            await initialize();
                            await cleanAbandonedWork(locked);
                            await upgradeRecoveryKey(locked);
                        },
                    ),
                signal,
            ),
        /** Report effective settings and key availability without blocking archive downloads. */
        settings: () =>
            run(async () => {
                const current = await settings();
                const environmentKeys = Object.keys(overrides);
                try {
                    const key = await readKey();

                    return {
                        ...current,
                        environmentKeys,
                        recoveryKeyId: key?.id ?? null,
                        recoveryKeyUnavailable: false,
                    };
                } catch (error) {
                    if (
                        !(error instanceof BackupError) ||
                        error.code !== "recovery_key_unavailable"
                    )
                        throw error;

                    // Keep archive downloads available even when the saved key is unreadable
                    return {
                        ...current,
                        environmentKeys,
                        recoveryKeyId: null,
                        recoveryKeyUnavailable: true,
                    };
                }
            }),

        list: () => run(() => list()),

        /** Update writable settings when the caller holds the current revision. */
        updateSettings: (
            revision: number,
            patch: unknown,
            signal?: AbortSignal,
        ) =>
            run(
                async (combined) =>
                    withBackupLock(
                        options.directory,
                        combined,
                        async (locked) => {
                            const current = await storedSettings();
                            if (current.revision !== revision)
                                throw new BackupError("settings_conflict");

                            // Validate the requested patch before adding another settings revision
                            const changes = settingsPatchSchema.parse(patch);
                            if (
                                Object.keys(changes).some(
                                    (key) => key in overrides,
                                )
                            )
                                throw new BackupError("environment_managed");
                            const next = settingsSchema.parse({
                                ...current,
                                ...changes,
                                revision: current.revision + 1,
                            });

                            // Test the effective settings without persisting environment overrides
                            const effective = { ...next, ...overrides };
                            if (effective.remote && !effective.encryption)
                                throw new BackupError(
                                    "remote_encryption_required",
                                );

                            locked.throwIfAborted();
                            await writePrivateJson(settingsPath, next);

                            return effective;
                        },
                    ),
                signal,
            ),
        /** Return the existing recovery key or generate it under the writer lock. */
        recoveryKey: (signal?: AbortSignal) =>
            run(
                async (combined) =>
                    withBackupLock(
                        options.directory,
                        combined,
                        async (locked) => {
                            await initialize();
                            const existing = await readKey(locked);
                            if (existing) return existing;

                            // Persist a sealed key record and drop its temporary raw bytes
                            const material = randomBytes(RECOVERY_KEY_BYTES);
                            let key: RecoveryKey;
                            try {
                                key = recoveryKeyFile.parse({
                                    version: 2,
                                    id: recoveryKeyId(material, 2),
                                    key: material.toString("hex"),
                                    createdAt: new Date(clock()).toISOString(),
                                });
                            } finally {
                                material.fill(0);
                            }

                            locked.throwIfAborted();
                            await sealKey(key, locked);

                            return key;
                        },
                    ),
                signal,
            ),
        /** Publish a complete local backup before attempting upload or retention. */
        create: (signal?: AbortSignal, context: { runId?: string } = {}) =>
            run(
                async (combined) =>
                    withBackupLock(
                        options.directory,
                        combined,
                        async (locked) => {
                            // Check effective settings and recovery key availability before taking a snapshot
                            const config = await settings();
                            await cleanAbandonedWork(locked);
                            const recovery = config.encryption
                                ? await readKey(locked)
                                : null;
                            if (config.encryption && !recovery)
                                throw new BackupError("recovery_key_required");

                            // Order backups independently of wall-clock changes
                            const createdAt = new Date(clock()).toISOString();
                            const sequence =
                                ((await list())[0]?.sequence ?? 0) + 1;
                            const id = `${Date.parse(createdAt)}-${randomUUID()}`;
                            const temporary = await mkdtemp(
                                join(work, "create-"),
                            );
                            let backup: BackupRecord;
                            let stage = "manifest";
                            try {
                                const dump = join(temporary, "database.dump");
                                const payload = join(
                                    temporary,
                                    "archive.stash",
                                );

                                // Capture the metadata and original instance key together with the data
                                const manifest: BackupManifest = {
                                    format: 1,
                                    createdAt,
                                    ...(await options.manifest(locked)),
                                };
                                stage = "instance_metadata";
                                const instanceMetadata = Buffer.from(
                                    JSON.stringify(
                                        instanceSecretsSchema.parse({
                                            version: 1,
                                            encryptionKey:
                                                options.encryptionKey(),
                                        }),
                                    ),
                                );
                                const recoveryKey = recovery
                                    ? Buffer.from(recovery.key, "hex")
                                    : undefined;

                                // Pause mutations across both native dump staging and file capture
                                stage = "snapshot";
                                let captured: Awaited<
                                    ReturnType<typeof createArchive>
                                >;
                                try {
                                    captured = await options.snapshot(
                                        async (captureSignal) => {
                                            stage = "database_dump";
                                            const databaseDump =
                                                await stageDatabaseDump(
                                                    dump,
                                                    recoveryKey !== undefined,
                                                    (output) =>
                                                        options.dump(
                                                            output,
                                                            temporary,
                                                            captureSignal,
                                                        ),
                                                    captureSignal,
                                                );
                                            stage = "archive";

                                            // Protect compressed bytes before writing them to the archive destination
                                            return createArchive({
                                                destination: payload,
                                                databaseDump,
                                                instanceMetadata,
                                                manifest,
                                                recoveryKey,
                                                maxStoredBytes: maxArchiveBytes,
                                                directories: [
                                                    {
                                                        path: options.storageDirectory,
                                                        prefix: "storage",
                                                    },
                                                    {
                                                        path: options.applicationDirectory,
                                                        prefix: "application",
                                                        excludeRootEntries: [
                                                            PRO_STATE_DIRECTORY,
                                                        ],
                                                    },
                                                ],
                                                signal: captureSignal,
                                            });
                                        },
                                        locked,
                                        context,
                                    );
                                } finally {
                                    instanceMetadata.fill(0);
                                    recoveryKey?.fill(0);
                                }

                                // Publish the complete metadata and archive together after removing the staging dump
                                stage = "publish";
                                await unlink(dump);
                                backup = backupSchema.parse({
                                    version: 1,
                                    id,
                                    createdAt,
                                    sequence,
                                    ...captured,
                                    encryption: recovery
                                        ? PQ_BACKUP_ENCRYPTION
                                        : "none",
                                    recoveryKeyId: recovery?.id ?? null,
                                    appVersion: manifest.appVersion,
                                    sourceCommit: manifest.sourceCommit,
                                    postgresVersion: manifest.postgresVersion,
                                });
                                await writePrivateJson(
                                    join(temporary, "metadata.json"),
                                    backup,
                                );
                                locked.throwIfAborted();
                                await rename(temporary, join(archives, id));
                                await syncDirectory(archives);
                            } catch (error) {
                                reportFailure(
                                    error,
                                    stage,
                                    id,
                                    context.runId,
                                    false,
                                );
                                await removeWorking(temporary, error);
                                throw error;
                            }

                            // Upload failure can degrade the run without invalidating the published backup
                            const warnings: BackupResult["warnings"][number][] =
                                [];
                            let remote: BackupResult["remote"] =
                                "not_requested";
                            if (config.remote) {
                                try {
                                    // Keep local legacy archives without sending plaintext to the provider
                                    if (backup.encryption === "none")
                                        throw new BackupError(
                                            "remote_encryption_required",
                                        );
                                    if (!options.upload)
                                        throw new Error(
                                            "Remote backup service is unavailable",
                                        );
                                    await options.upload(
                                        backup,
                                        pathFor(id),
                                        locked,
                                    );
                                    remote = "uploaded";
                                } catch (error) {
                                    remote = "failed";
                                    if (backup.encryption === "none")
                                        warnings.push(
                                            "remote_encryption_required",
                                        );
                                    else if (
                                        error instanceof ProError &&
                                        error.code === "payload_too_large"
                                    )
                                        warnings.push(
                                            "remote_archive_too_large",
                                        );
                                    else if (
                                        error instanceof ProError &&
                                        error.code === "pro_tls_failed"
                                    )
                                        warnings.push("pro_tls_failed");
                                    else warnings.push("remote_failed");

                                    reportFailure(
                                        error,
                                        "upload",
                                        id,
                                        context.runId,
                                        true,
                                    );
                                }
                            }

                            // Enforce retention only after the new archive is safely published
                            try {
                                const older = (await list()).slice(
                                    LOCAL_BACKUP_RETENTION,
                                );
                                for (const item of older) {
                                    locked.throwIfAborted();
                                    await rm(join(archives, item.id), {
                                        recursive: true,
                                    });
                                }
                                await syncDirectory(archives);
                            } catch (error) {
                                warnings.push("retention_failed");
                                reportFailure(
                                    error,
                                    "retention",
                                    id,
                                    context.runId,
                                    true,
                                );
                            }

                            return {
                                backup,
                                remote,
                                warnings,
                            } satisfies BackupResult;
                        },
                    ),
                signal,
            ),
        /** Open and track a validated archive download until its stream closes. */
        download: (id: string) =>
            run(async (signal) => {
                await initialize();
                const metadata = await record(id);
                const file = await regularFile(pathFor(id));
                try {
                    // Transfer descriptor ownership only after validating the archive and cancellation state
                    if ((await file.stat()).size !== metadata.size)
                        throw new Error("Backup size does not match metadata");
                    signal.throwIfAborted();
                    const stream = file.createReadStream({ autoClose: true });
                    streams.add(stream);
                    stream.once("close", () => streams.delete(stream));

                    return {
                        metadata,
                        stream,
                        filename: `stash-${id}.stashbackup`,
                    };
                } catch (error) {
                    await file.close();
                    throw error;
                }
            }),
        /** Consume verified local recovery data within the staging lock and cleanup lifetime. */
        withPreparedRestore: <T>(
            id: string,
            key: string | undefined,
            operation: (
                archive: PreparedBackup,
                signal: AbortSignal,
            ) => Promise<T>,
            signal?: AbortSignal,
        ): Promise<T> =>
            run(
                (combined) =>
                    withBackupLock(
                        options.directory,
                        combined,
                        async (locked) => {
                            await initialize();
                            const metadata = await record(id);
                            const staging = await mkdtemp(
                                join(work, "restore-"),
                            );
                            let result: T;
                            try {
                                // Verify the archive bytes once while copying from the owned path into private staging
                                const archive = await prepareRecovery({
                                    source: pathFor(id),
                                    workDirectory: staging,
                                    key,
                                    expected: metadata,
                                    signal: locked,
                                    validateDump: options.validateDump,
                                    maxArchiveBytes,
                                });

                                try {
                                    locked.throwIfAborted();
                                    result = await operation(
                                        {
                                            replayFiles: archive.replayFiles,
                                            manifest: archive.manifest,
                                            databaseDump: archive.databaseDump,
                                            instanceSecrets:
                                                archive.instanceSecrets,
                                        },
                                        locked,
                                    );
                                } catch (error) {
                                    // Preserve the consumer failure if disposal also fails
                                    try {
                                        await archive.dispose();
                                    } catch (cleanup) {
                                        throw new AggregateError(
                                            [error, cleanup],
                                            "Backup staging could not be removed",
                                        );
                                    }
                                    throw error;
                                }

                                await archive.dispose();
                            } catch (error) {
                                await removeWorking(staging, error);
                                throw error;
                            }

                            await removeWorking(staging);

                            return result;
                        },
                    ),
                signal,
            ),
        /** Cancel active work and wait until downloads release their file handles. */
        close: async (): Promise<void> => {
            stopping.abort();
            for (const stream of streams) stream.destroy();
            await Promise.allSettled([...operations]);

            // Download operations may still have been handing off streams during shutdown
            await Promise.all(
                [...streams].map(
                    (stream) =>
                        new Promise<void>((done) => {
                            if (stream.closed) {
                                done();

                                return;
                            }
                            stream.once("close", done);
                            stream.destroy();
                        }),
                ),
            );
        },
    };
};

/**
 * Derive the identifier used to associate an exported key with its archives.
 *
 * @param key - The raw recovery key bytes.
 * @param version - Selects the historical digest or the current SHA-512 digest.
 *
 * @returns The fixed-width identifier used by both key versions.
 */
const recoveryKeyId = (
    key: Uint8Array,
    version: RecoveryKey["version"],
): string =>
    createHash(version === 1 ? "sha256" : "sha512")
        .update(key)
        .digest("hex")
        .slice(0, 64);

/**
 * Open a regular backup file and verify its identity across the open.
 *
 * @param path - The path inside an already verified backup directory.
 *
 * @returns An owned file handle.
 *
 * @throws {Error} If the file cannot be opened safely.
 */
const regularFile = async (path: string): Promise<FileHandle> => {
    const expected = await lstat(path);
    if (!expected.isFile() || expected.isSymbolicLink())
        throw new Error("Invalid backup file");

    const file = await open(
        path,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );

    // Check the descriptor against the original path to detect a replacement
    const actual = await file.stat();
    if (
        !actual.isFile() ||
        actual.ino !== expected.ino ||
        actual.dev !== expected.dev
    ) {
        await file.close();
        throw new Error("Backup file changed while opening");
    }

    return file;
};
