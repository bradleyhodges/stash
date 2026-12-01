import { createHash, randomBytes, randomUUID } from "node:crypto";
import { constants, type ReadStream } from "node:fs";
import {
    lstat,
    mkdtemp,
    open,
    opendir,
    readdir,
    rename,
    rm,
    stat,
    unlink,
} from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import {
    type LogDetails,
    safeErrorDetails,
    safeLogDetails,
} from "@repo/observability/log-record";
import { coreApplicationLogger } from "@repo/observability/server";
import { MAX_RECOVERY_UPLOAD_BYTES } from "@repo/setup/recovery";

import {
    type BackupManifest,
    createArchive,
    extractArchive,
} from "./archive.js";
import { decryptArchive, encryptArchive } from "./archive-crypto.js";
import {
    type BackupRecord,
    type BackupResult,
    type BackupSettings,
    backupId,
    backupSchema,
    instanceSecretsSchema,
    recoverySchema,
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
    dump: (
        output: string,
        workingDirectory: string,
        signal: AbortSignal,
    ) => Promise<void>;
    validateDump: (
        input: string,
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

const defaultSettings: BackupSettings = {
    version: 1,
    revision: 1,
    encryption: true,
    remote: false,
};

async function regularFile(path: string) {
    const expected = await lstat(path);
    if (!expected.isFile() || expected.isSymbolicLink())
        throw new Error("Invalid backup file");
    const file = await open(
        path,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
    );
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
}

async function hashFile(path: string, signal: AbortSignal): Promise<string> {
    const file = await regularFile(path);
    const digest = createHash("sha256");
    try {
        for await (const chunk of file.createReadStream({
            autoClose: false,
            signal,
        }))
            digest.update(chunk);
        signal.throwIfAborted();

        return digest.digest("hex");
    } finally {
        await file.close();
    }
}

/** Local backup controller. HTTP authorization and scheduled execution remain separate adapters. */
export function createBackupService(options: BackupServiceOptions) {
    for (const path of [
        options.directory,
        options.storageDirectory,
        options.applicationDirectory,
    ]) {
        if (!isAbsolute(path)) throw new Error("Backup paths must be absolute");
    }
    const clock = options.clock ?? Date.now;
    /** Retain failures locally while public results contain only fixed warning codes. */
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
    const overrides = settingsPatchSchema.parse(options.overrides ?? {});
    const archives = join(options.directory, "archives"),
        work = join(options.directory, "work");
    const settingsPath = join(options.directory, "settings.json"),
        keyPath = join(options.directory, "recovery.json");
    const stopping = new AbortController();
    const operations = new Set<Promise<unknown>>();
    const streams = new Set<ReadStream>();
    async function initialize() {
        await privateDirectory(options.directory);
        await privateDirectory(archives);
        await privateDirectory(work);
    }
    function run<T>(
        operation: (signal: AbortSignal) => Promise<T>,
        signal?: AbortSignal,
    ): Promise<T> {
        const combined = AbortSignal.any([
            stopping.signal,
            ...(signal ? [signal] : []),
        ]);
        const pending = Promise.resolve().then(() => {
            combined.throwIfAborted();

            return operation(combined);
        });
        operations.add(pending);
        void pending.finally(() => operations.delete(pending)).catch(() => {});

        return pending;
    }
    async function storedSettings() {
        await initialize();

        return settingsSchema.parse(
            (await readPrivateJson(settingsPath)) ?? defaultSettings,
        );
    }
    async function settings() {
        return { ...(await storedSettings()), ...overrides };
    }
    async function readKey() {
        const raw = await readPrivateJson(keyPath);
        if (raw === null) return null;
        const key = recoverySchema.parse(raw);
        if (
            createHash("sha256")
                .update(Buffer.from(key.key, "hex"))
                .digest("hex") !== key.id
        )
            throw new Error("Backup recovery key is invalid");

        return key;
    }
    async function record(id: string) {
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
    }
    async function list() {
        await initialize();
        const entries = await readdir(archives, { withFileTypes: true });
        if (entries.length > 1000)
            throw new Error("Backup directory contains too many entries");
        const result: BackupRecord[] = [];
        for (const entry of entries) {
            if (!backupId.safeParse(entry.name).success) continue;
            result.push(await record(entry.name));
        }

        return result.sort(
            (a, b) => b.sequence - a.sequence || b.id.localeCompare(a.id),
        );
    }
    const pathFor = (id: string) =>
        join(archives, backupId.parse(id), "archive.stash");
    async function removeWorking(directory: string, originalError?: unknown) {
        try {
            await rm(directory, { recursive: true, force: true });
        } catch (error) {
            throw new AggregateError(
                [...(originalError ? [originalError] : []), error],
                "Backup staging could not be removed",
            );
        }
    }
    /** Remove sensitive staging left by interrupted operations while holding the backup lock. */
    const cleanAbandonedWork = async (signal: AbortSignal): Promise<void> => {
        // Backup creation and prepared-restore consumers both keep this lock until cleanup.
        let visited = 0;
        for await (const entry of await opendir(work)) {
            signal.throwIfAborted();
            if (++visited > 1000)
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
        initialize: (signal: AbortSignal) =>
            run(
                (combined) =>
                    withBackupLock(
                        options.directory,
                        combined,
                        async (locked) => {
                            await initialize();
                            await cleanAbandonedWork(locked);
                        },
                    ),
                signal,
            ),
        settings: () =>
            run(async () => {
                const current = await settings();

                return {
                    ...current,
                    environmentKeys: Object.keys(overrides),
                    recoveryKeyId: (await readKey())?.id ?? null,
                };
            }),
        list: () => run(() => list()),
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
                            locked.throwIfAborted();
                            await writePrivateJson(settingsPath, next);

                            return { ...next, ...overrides };
                        },
                    ),
                signal,
            ),
        recoveryKey: (signal?: AbortSignal) =>
            run(
                async (combined) =>
                    withBackupLock(
                        options.directory,
                        combined,
                        async (locked) => {
                            await initialize();
                            const existing = await readKey();
                            if (existing) return existing;
                            const material = randomBytes(32);
                            const key = recoverySchema.parse({
                                version: 1,
                                id: createHash("sha256")
                                    .update(material)
                                    .digest("hex"),
                                key: material.toString("hex"),
                                createdAt: new Date(clock()).toISOString(),
                            });
                            locked.throwIfAborted();
                            await writePrivateJson(keyPath, key);

                            return key;
                        },
                    ),
                signal,
            ),
        create: (signal?: AbortSignal, context: { runId?: string } = {}) =>
            run(
                async (combined) =>
                    withBackupLock(
                        options.directory,
                        combined,
                        async (locked) => {
                            const config = await settings();
                            await cleanAbandonedWork(locked);
                            const recovery = config.encryption
                                ? await readKey()
                                : null;
                            if (config.encryption && !recovery)
                                throw new BackupError("recovery_key_required");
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
                                const dump = join(temporary, "database.dump"),
                                    archive = join(temporary, "backup.tar.gz");
                                const manifest: BackupManifest = {
                                    format: 1,
                                    createdAt,
                                    ...(await options.manifest(locked)),
                                };
                                const instanceMetadata = join(
                                    temporary,
                                    "instance.json",
                                );
                                stage = "instance_metadata";
                                await writePrivateJson(
                                    instanceMetadata,
                                    instanceSecretsSchema.parse({
                                        version: 1,
                                        encryptionKey: options.encryptionKey(),
                                    }),
                                );
                                stage = "snapshot";
                                await options.snapshot(
                                    async (captureSignal) => {
                                        stage = "database_dump";
                                        await options.dump(
                                            dump,
                                            temporary,
                                            captureSignal,
                                        );
                                        stage = "archive";
                                        await createArchive({
                                            destination: archive,
                                            databaseDump: dump,
                                            instanceMetadata,
                                            manifest,
                                            directories: [
                                                {
                                                    path: options.storageDirectory,
                                                    prefix: "storage",
                                                },
                                                {
                                                    path: options.applicationDirectory,
                                                    prefix: "application",
                                                },
                                            ],
                                            signal: captureSignal,
                                        });
                                    },
                                    locked,
                                    context,
                                );
                                const payload = join(
                                    temporary,
                                    "archive.stash",
                                );
                                stage = "encryption";
                                if (recovery) {
                                    await encryptArchive(
                                        archive,
                                        payload,
                                        Buffer.from(recovery.key, "hex"),
                                        locked,
                                    );
                                    await unlink(archive);
                                } else await rename(archive, payload);
                                stage = "publish";
                                await unlink(dump);
                                await unlink(instanceMetadata);
                                // Count the complete encrypted envelope before publishing, uploading or rotating good backups.
                                const size = (await stat(payload)).size;
                                if (size > maxArchiveBytes)
                                    throw new Error(
                                        "Backup exceeds the supported restore archive limit",
                                    );
                                backup = backupSchema.parse({
                                    version: 1,
                                    id,
                                    createdAt,
                                    sequence,
                                    size,
                                    sha256: await hashFile(payload, locked),
                                    encryption: recovery
                                        ? "aes-256-gcm"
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
                            const warnings: (
                                | "retention_failed"
                                | "remote_failed"
                            )[] = [];
                            let remote: BackupResult["remote"] =
                                "not_requested";
                            if (config.remote) {
                                try {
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
                                    warnings.push("remote_failed");
                                    reportFailure(
                                        error,
                                        "upload",
                                        id,
                                        context.runId,
                                        true,
                                    );
                                }
                            }
                            try {
                                const older = (await list()).slice(5);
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
        download: (id: string) =>
            run(async (signal) => {
                await initialize();
                const metadata = await record(id);
                const file = await regularFile(pathFor(id));
                try {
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
        /** Use verified local backup contents only while holding the staging lock. */
        withPreparedRestore: <T>(
            id: string,
            key: string | undefined,
            operation: (
                archive: { directory: string; manifest: BackupManifest },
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
                            const metadata = await record(id),
                                input = pathFor(id);
                            if (
                                (await hashFile(input, locked)) !==
                                metadata.sha256
                            )
                                throw new Error(
                                    "Backup checksum does not match",
                                );
                            const staging = await mkdtemp(
                                join(work, "restore-"),
                            );
                            let result: T;
                            try {
                                let source = input;
                                if (metadata.encryption === "aes-256-gcm") {
                                    if (!key || !/^[a-f0-9]{64}$/i.test(key))
                                        throw new Error(
                                            "A valid recovery key is required",
                                        );
                                    source = join(staging, "decrypted.tar.gz");
                                    await decryptArchive(
                                        input,
                                        source,
                                        Buffer.from(key, "hex"),
                                        locked,
                                    );
                                }
                                const directory = join(staging, "contents");
                                const archive = await extractArchive({
                                    source,
                                    stagingDirectory: directory,
                                    signal: locked,
                                });
                                await options.validateDump(
                                    join(directory, "database.dump"),
                                    staging,
                                    locked,
                                );
                                if (source !== input) await unlink(source);
                                instanceSecretsSchema.parse(
                                    await readPrivateJson(
                                        join(directory, "instance.json"),
                                    ),
                                );

                                locked.throwIfAborted();
                                result = await operation(
                                    { directory, manifest: archive.manifest },
                                    locked,
                                );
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
        async close() {
            stopping.abort();
            for (const stream of streams) stream.destroy();
            await Promise.allSettled([...operations]);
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
}
