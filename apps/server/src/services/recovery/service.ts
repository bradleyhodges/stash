import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import type { Readable } from "node:stream";
import {
    type RecoveryErrorCode,
    type RecoveryInput,
    type RecoveryStatus,
    recoveryFinished,
    recoveryInputSchema,
    recoveryStatusSchema,
} from "@repo/setup/recovery";
import { z } from "zod";
import type { Environment } from "../../config.js";
import { waitUnlessAborted } from "../../lib/abort.js";
import { MaintenanceError } from "../../maintenance.js";
import { isSetupAvailable } from "../../setup/provision.js";
import {
    privateDirectory,
    readPrivateJson,
    withBackupLock,
    writePrivateJson,
} from "../backups/private-files.js";
import type { BackupServiceOptions } from "../backups/service.js";
import { servicePaths } from "../paths.js";
import { ProError } from "../pro/errors.js";
import type { RemoteBackup } from "../pro/remote-contracts.js";
import type { ProService } from "../pro/service.js";
import {
    type CapturedRecoveryArchive,
    captureRecoveryArchive,
} from "./capture.js";
import { resolveRecoveryCommit } from "./commit.js";
import { configuration } from "./database-resources.js";
import {
    liveRecoveryIdentity,
    withLiveRecoveryDatabase,
} from "./live-database.js";
import {
    captureRecoveryUpload,
    cleanupRecoveryOperation,
    requireRecoverySpace,
} from "./operation-files.js";
import { RecoveryArchiveKeyError } from "./prepare.js";
import { restoreArchive } from "./restore.js";
import {
    type RecoveryService,
    RecoveryServiceError,
} from "./service-contract.js";
import { RecoveryStateError } from "./state.js";

const DEFAULT_OPERATION_TIMEOUT_MS = 2 * 60 * 60_000;
const ACCESS_TOKEN_PATTERN = /^[a-f0-9]{64}$/;

const RECORD_FIELDS = {
    binding: z.string().regex(/^[a-f0-9]{64}$/),
    status: recoveryStatusSchema,
    commitStarted: z.boolean(),
};

const RECORD_SCHEMA = z.discriminatedUnion("version", [
    z.strictObject({
        ...RECORD_FIELDS,
        version: z.literal(1),
        tokenHash: z.string().regex(/^[a-f0-9]{64}$/),
    }),
    z.strictObject({
        ...RECORD_FIELDS,
        version: z.literal(2),
        tokenHash: z.string().regex(/^[a-f0-9]{128}$/),
    }),
    z.strictObject({
        ...RECORD_FIELDS,
        version: z.literal(3),
        binding: z.string().regex(/^[a-f0-9]{128}$/),
        tokenHash: z.string().regex(/^[a-f0-9]{128}$/),
    }),
]);

type RecoveryRecord = z.infer<typeof RECORD_SCHEMA>;

interface Upload {
    stream: Readable;
    signal: AbortSignal;
    resolve(status: RecoveryStatus): void;
    reject(error: RecoveryServiceError): void;
}

interface Operation {
    record: RecoveryRecord;
    abort: AbortController;
    wake(): void;
    upload?: Upload;
    work?: Promise<void>;
}

interface RecoveryServiceOptions {
    env?: Environment;
    supported(): boolean;
    pro: Pick<ProService, "activate" | "getRemoteBackup" | "downloadRemote">;
    snapshot: BackupServiceOptions["snapshot"];
    firstRun?: typeof isSetupAvailable;
    restore?: typeof restoreArchive;
    timeoutMs?: number;
    report?(
        code: RecoveryErrorCode,
        error?: unknown,
        context?: {
            operationId: string;
            stage: string;
            source: RecoveryStatus["source"];
            commitStarted: boolean;
        },
    ): void;
}

interface Deferred<T> {
    promise: Promise<T>;
    resolve: (value: T) => void;
    reject: (error: unknown) => void;
}

/** Let admission or upload readiness settle independently of background work. */
const deferred = <T>(): Deferred<T> => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((yes, no) => {
        resolve = yes;
        reject = no;
    });

    return { promise, resolve, reject };
};

/**
 * Classify failures without exposing raw diagnostics in operation status.
 *
 * @param error - The recovery, cleanup or provider failure.
 *
 * @returns The fixed public error code.
 */
const failureCode = (error: unknown): RecoveryErrorCode => {
    if (
        error instanceof MaintenanceError &&
        ["recovery_required", "resume_failed"].includes(error.code)
    )
        return "recovery_required";

    if (error instanceof MaintenanceError) {
        if (error.code === "busy") return "busy";
        if (error.code === "cancelled") return "cancelled";
        if (
            ["unsupported", "unavailable", "deadline_exceeded"].includes(
                error.code,
            )
        )
            return "unavailable";
    }

    if (error instanceof AggregateError) {
        // Uncertainty about the commit decision takes precedence over cleanup failures
        if (
            error.errors.some(
                (entry: unknown) => failureCode(entry) === "recovery_required",
            )
        )
            return "recovery_required";

        return "storage_unavailable";
    }

    if (error instanceof RecoveryServiceError) return error.code;
    if (error instanceof RecoveryArchiveKeyError) return "wrong_key";
    if (error instanceof RecoveryStateError && error.code === "configured")
        return "configured";

    if (error instanceof ProError) {
        if (error.code === "data_unavailable") return "no_backup";
        if (error.code === "pro_tls_failed") return error.code;
        return "pro_unavailable";
    }

    if (error instanceof Error && "code" in error && error.code === "ELOCKED")
        return "busy";
    if (
        error instanceof Error &&
        "code" in error &&
        ["ENOSPC", "EACCES", "EROFS"].includes(String(error.code))
    )
        return "storage_unavailable";

    return "invalid_backup";
};

/**
 * Create the first-run recovery service for one browser-owned operation at a time.
 *
 * @param options - Instance admission, private archive access and maintenance dependencies.
 *
 * @returns The recovery operations and startup and shutdown controls.
 *
 * @remarks The operation journal holds only ownership and bounded progress.
 * Pro activation handles the submitted product key separately.
 */
export const createRecoveryService = (
    options: RecoveryServiceOptions,
): RecoveryService & {
    initialize(signal: AbortSignal): Promise<void>;
    close(): Promise<void>;
} => {
    const env = options.env ?? process.env;
    const directory = join(servicePaths(env).data, "recovery");
    const metadata = join(directory, "operation.json");
    const shutdown = new AbortController();
    let initialized = false;
    let current: Operation | undefined;
    let saved: RecoveryRecord | undefined;
    let writes = Promise.resolve();
    const workspace = (id: string): string => join(directory, "operations", id);

    /**
     * Verify token format and hash it with the algorithm recorded by its writer.
     *
     * @param token - The browser's private operation token.
     * @param version - The journal version that owns the digest format.
     *
     * @returns The hexadecimal digest used for constant-time ownership checks.
     */
    const tokenHash = (
        token: string,
        version: RecoveryRecord["version"],
    ): string => {
        if (!ACCESS_TOKEN_PATTERN.test(token))
            throw new RecoveryServiceError("access_denied");

        return createHash(version === 1 ? "sha256" : "sha512")
            .update(token)
            .digest("hex");
    };

    const owns = (record: RecoveryRecord, token: string): boolean =>
        timingSafeEqual(
            Buffer.from(record.tokenHash, "hex"),
            Buffer.from(tokenHash(token, record.version), "hex"),
        );

    /** Check the database binding with the digest used by the writer. */
    const matchesDatabase = (record: RecoveryRecord): boolean =>
        record.binding ===
        liveRecoveryIdentity(env, record.version === 3 ? "sha512" : "sha256");

    /**
     * Serialize durable status writes without blocking later writes on an earlier failure.
     *
     * @param record - The safe status and ownership metadata to publish.
     */
    const persist = (record: RecoveryRecord): Promise<void> => {
        const next = writes.then(() => writePrivateJson(metadata, record));
        writes = next.catch(() => {});

        return next;
    };

    /** Admit only after startup reconciliation and validation of owner credentials. */
    const available = (): boolean => {
        if (!initialized || shutdown.signal.aborted || !options.supported())
            return false;

        try {
            configuration(env);
            liveRecoveryIdentity(env);

            return /^[a-f0-9]{64}$/i.test(env.STASH_ENCRYPTION_KEY ?? "");
        } catch {
            return false;
        }
    };

    /** Return a detached status only to the browser that owns the current or saved operation. */
    const status = (token: string): RecoveryStatus | null => {
        const record = current?.record ?? saved;

        return record && owns(record, token) ? { ...record.status } : null;
    };

    return {
        available,
        /** Reconcile the previous owner's safe record before accepting another operation. */
        initialize: async (signal: AbortSignal): Promise<void> => {
            if (initialized) return;

            await withBackupLock(
                directory,
                signal,
                async (locked, ownsLock) => {
                    const raw = await readPrivateJson(metadata);
                    if (raw !== null) {
                        const record = RECORD_SCHEMA.parse(raw);
                        if (!matchesDatabase(record))
                            throw new Error(
                                "Recovery operation belongs to a different database",
                            );

                        // Resolve an interrupted commit before turning the record into a terminal status
                        if (
                            !recoveryFinished(record.status) ||
                            (record.commitStarted &&
                                record.status.phase !== "completed")
                        ) {
                            const committed =
                                record.commitStarted &&
                                (await withLiveRecoveryDatabase(
                                    env,
                                    locked,
                                    (client) =>
                                        resolveRecoveryCommit(
                                            client,
                                            record.status.id,
                                        ),
                                ));

                            record.status = {
                                ...record.status,
                                phase: committed ? "completed" : "failed",
                                ...(committed
                                    ? {}
                                    : { errorCode: "cancelled" as const }),
                            };
                            if (committed) delete record.status.errorCode;
                        }

                        // Revalidate lease ownership before reclaiming resources and publishing status
                        locked.throwIfAborted();
                        if (!ownsLock())
                            throw new RecoveryServiceError("unavailable");
                        await cleanupRecoveryOperation(
                            workspace(record.status.id),
                            env,
                        );
                        locked.throwIfAborted();
                        if (!ownsLock())
                            throw new RecoveryServiceError("unavailable");
                        await persist(record);
                        saved = record;
                    }
                },
            );

            initialized = true;
        },

        /** Admit idempotently by browser token and start one lock-owned background operation. */
        begin: async (
            raw: RecoveryInput,
            token: string,
            signal: AbortSignal,
        ): Promise<RecoveryStatus> => {
            signal.throwIfAborted();
            if (!available()) throw new RecoveryServiceError("unavailable");
            const digest = tokenHash(token, 3);
            const input = recoveryInputSchema.safeParse(raw);
            if (!input.success) throw new RecoveryServiceError("invalid_input");

            if (current) {
                if (owns(current.record, token))
                    return { ...current.record.status };
                throw new RecoveryServiceError("busy");
            }

            // Publish only a digest and bounded progress, retaining submitted keys in memory
            const record: RecoveryRecord = {
                version: 3,
                binding: liveRecoveryIdentity(env),
                tokenHash: digest,
                commitStarted: false,
                status: {
                    id: randomUUID(),
                    source: input.data.source,
                    phase:
                        input.data.source === "upload"
                            ? "awaiting_upload"
                            : "downloading",
                    ...(input.data.source === "upload"
                        ? {
                              totalBytes: input.data.archiveSize,
                              bytesReceived: 0,
                          }
                        : {}),
                },
            };

            // Separate admission and upload progress from the full background lifetime
            const uploadReady = deferred<void>();
            const admitted = deferred<RecoveryStatus>();
            const operation: Operation = {
                record,
                abort: new AbortController(),
                wake: () => uploadReady.resolve(),
            };
            current = operation;
            const timer = setTimeout(
                () => operation.abort.abort(),
                options.timeoutMs ?? DEFAULT_OPERATION_TIMEOUT_MS,
            );
            timer.unref();
            const combined = AbortSignal.any([
                operation.abort.signal,
                shutdown.signal,
            ]);
            const workDirectory = workspace(record.status.id);
            const inputPath = join(workDirectory, "input.stashbackup");
            let accepted = false;
            let published = false;
            let inputValue: RecoveryInput | undefined = input.data;

            /**
             * Report a diagnostic without including the browser token or submitted keys.
             *
             * @param code - The public recovery error classification.
             * @param error - The underlying diagnostic for the injected reporter.
             * @param stage - The failed phase, defaulting to current progress.
             */
            const report = (
                code: RecoveryErrorCode,
                error?: unknown,
                stage: string = record.status.phase,
            ): void => {
                options.report?.(code, error, {
                    operationId: record.status.id,
                    source: record.status.source,
                    stage,
                    commitStarted: record.commitStarted,
                });
            };

            /**
             * Settle public failure state while respecting a completed or uncertain commit.
             *
             * @param error - The original operation failure.
             */
            const fail = (error: unknown): void => {
                const failedPhase = record.status.phase;
                if (record.status.phase === "completed") {
                    report("storage_unavailable", error);
                    return;
                }

                let code = failureCode(error);
                if (
                    code !== "recovery_required" &&
                    (combined.aborted || operation.upload?.signal.aborted) &&
                    !record.commitStarted
                )
                    code = "cancelled";

                record.status.phase =
                    code === "cancelled" ? "cancelled" : "failed";
                record.status.errorCode = code;
                operation.upload?.reject(new RecoveryServiceError(code));
                operation.upload = undefined;
                if (!accepted) admitted.reject(new RecoveryServiceError(code));
                if (code !== "cancelled") report(code, error, failedPhase);
            };

            operation.work = (async () => {
                try {
                    await withBackupLock(
                        directory,
                        combined,
                        async (locked, ownsLock) => {
                            /** Persist while this operation still owns the cross-process lease. */
                            const save = async (): Promise<void> => {
                                if (!ownsLock())
                                    throw new RecoveryServiceError(
                                        "recovery_required",
                                    );
                                await persist(record);
                            };

                            let capture: CapturedRecoveryArchive | undefined;
                            try {
                                signal.throwIfAborted();
                                if (
                                    !(await (
                                        options.firstRun ?? isSetupAvailable
                                    )())
                                )
                                    throw new RecoveryServiceError(
                                        "configured",
                                    );

                                // Reload the previous record under the lock because another process may have replaced it
                                const previous =
                                    await readPrivateJson(metadata);
                                if (previous !== null) {
                                    const parsed =
                                        RECORD_SCHEMA.safeParse(previous);
                                    if (
                                        !parsed.success ||
                                        !matchesDatabase(parsed.data)
                                    )
                                        throw new RecoveryServiceError(
                                            "recovery_required",
                                        );
                                    saved = parsed.data;
                                }
                                if (
                                    (await readPrivateJson(
                                        join(directory, "files.json"),
                                    )) !== null
                                )
                                    throw new RecoveryServiceError(
                                        "recovery_required",
                                    );
                                if (previous !== null && saved)
                                    await cleanupRecoveryOperation(
                                        workspace(saved.status.id),
                                        env,
                                    );

                                // Admit only after durable publication and a private staging reservation
                                await save();
                                published = true;
                                await privateDirectory(workDirectory);
                                if (inputValue?.source === "upload")
                                    await requireRecoverySpace(
                                        workDirectory,
                                        inputValue.archiveSize,
                                    );
                                accepted = true;
                                admitted.resolve({ ...record.status });
                                let expected: RemoteBackup | undefined;
                                if (inputValue?.source === "upload") {
                                    // Bind both the lock lifetime and the upload connection to capture
                                    await waitUnlessAborted(
                                        uploadReady.promise,
                                        locked,
                                    );
                                    const upload = operation.upload;
                                    if (!upload)
                                        throw new RecoveryServiceError(
                                            "cancelled",
                                        );
                                    const captureSignal = AbortSignal.any([
                                        locked,
                                        upload.signal,
                                    ]);
                                    capture = await captureRecoveryUpload({
                                        stream: upload.stream,
                                        path: inputPath,
                                        size: inputValue.archiveSize,
                                        signal: captureSignal,
                                        progress: (bytes) => {
                                            record.status.bytesReceived = bytes;
                                        },
                                    });
                                } else if (inputValue?.source === "pro") {
                                    // Use a fresh receipt to validate the currently granted remote archive
                                    await options.pro.activate(
                                        inputValue.productKey,
                                        locked,
                                    );
                                    const remote =
                                        await options.pro.getRemoteBackup(
                                            locked,
                                        );
                                    if (!remote)
                                        throw new RecoveryServiceError(
                                            "no_backup",
                                        );
                                    await requireRecoverySpace(
                                        workDirectory,
                                        remote.size,
                                    );
                                    record.status.totalBytes = remote.size;
                                    await save();
                                    expected = await options.pro.downloadRemote(
                                        async (stream, receipt, signal) => {
                                            // Recheck space if the grant refers to a different-sized archive
                                            if (receipt.size !== remote.size) {
                                                await requireRecoverySpace(
                                                    workDirectory,
                                                    receipt.size,
                                                );
                                                record.status.totalBytes =
                                                    receipt.size;
                                            }
                                            capture =
                                                await captureRecoveryArchive({
                                                    stream,
                                                    size: receipt.size,
                                                    path: inputPath,
                                                    hash:
                                                        receipt.sha256 ===
                                                        undefined
                                                            ? "sha512"
                                                            : "sha256",
                                                    signal,
                                                });
                                        },
                                        locked,
                                    );
                                    record.status.bytesReceived = expected.size;
                                } else
                                    throw new RecoveryServiceError(
                                        "invalid_input",
                                    );
                                if (!capture)
                                    throw new RecoveryServiceError(
                                        "invalid_backup",
                                    );

                                // Finish the upload response before the longer validation and maintenance work
                                record.status.phase = "validating";
                                await save();
                                operation.upload?.resolve({ ...record.status });
                                operation.upload = undefined;

                                const restored = await (
                                    options.restore ?? restoreArchive
                                )({
                                    id: record.status.id,
                                    source: capture,
                                    directory: workDirectory,
                                    encryptionKey: inputValue.encryptionKey,
                                    expected,
                                    env,
                                    signal: locked,
                                    snapshot: options.snapshot,
                                    restoring: async () => {
                                        record.status.phase = "restoring";
                                        await save();
                                    },
                                    committing: async () => {
                                        // Record the irreversible boundary before any COMMIT can be sent
                                        record.commitStarted = true;
                                        await save();
                                    },
                                });

                                if (restored?.cleanupRequired)
                                    report(
                                        "storage_unavailable",
                                        undefined,
                                        "cleanup",
                                    );
                                record.status.phase = "completed";
                                delete record.status.errorCode;
                                await save();
                            } catch (error) {
                                fail(error);
                                if (published && ownsLock()) await save();
                                else if (!ownsLock()) initialized = false;
                            } finally {
                                // Dispose of the captured archive before reclaiming database resources
                                await capture
                                    ?.close()
                                    .catch((error: unknown) =>
                                        report(
                                            "storage_unavailable",
                                            error,
                                            "cleanup",
                                        ),
                                    );
                                if (ownsLock()) {
                                    try {
                                        await cleanupRecoveryOperation(
                                            workDirectory,
                                            env,
                                        );
                                    } catch (error) {
                                        report(
                                            "storage_unavailable",
                                            error,
                                            "cleanup",
                                        );
                                        // Retain journals so startup or the next admission can retry cleanup
                                    }
                                }
                                if (published) saved = record;
                            }
                        },
                    );
                } catch (error) {
                    // A lock failure grants no authority to replace its durable record
                    fail(error);
                    if (published && error !== combined.reason)
                        initialized = false;
                } finally {
                    // Drop sensitive input and settle process-local ownership at the end
                    inputValue = undefined;
                    clearTimeout(timer);
                    current = undefined;
                }
            })().catch((error: unknown) => {
                report("storage_unavailable", error);
                initialized = false;
                if (accepted) saved = record;
                current = undefined;
            });

            return admitted.promise;
        },

        /** Give the first authorized upload exclusive ownership of the waiting body slot. */
        upload: async (
            token: string,
            stream: Readable,
            signal: AbortSignal,
        ): Promise<RecoveryStatus> => {
            signal.throwIfAborted();
            const operation = current;
            if (!operation || !owns(operation.record, token))
                throw new RecoveryServiceError("access_denied");
            if (
                operation.record.status.phase !== "awaiting_upload" ||
                operation.upload
            )
                throw new RecoveryServiceError("busy");

            operation.record.status.phase = "receiving";
            return new Promise<RecoveryStatus>((resolve, reject) => {
                operation.upload = { stream, signal, resolve, reject };
                operation.wake();
            });
        },

        status: async (
            token: string,
            signal: AbortSignal,
        ): Promise<RecoveryStatus | null> => {
            signal.throwIfAborted();

            return status(token);
        },

        /** Request cancellation only while the authorized operation remains reversible. */
        cancel: async (
            token: string,
            signal: AbortSignal,
        ): Promise<RecoveryStatus> => {
            signal.throwIfAborted();
            const result = status(token);
            if (!result) throw new RecoveryServiceError("access_denied");

            if (
                current &&
                !current.record.commitStarted &&
                !recoveryFinished(current.record.status)
            ) {
                current.record.status.phase = "cancelling";
                current.abort.abort();
                current.wake();
            }

            return status(token) ?? result;
        },

        /** Cancel waiting work and drain all operation and durable status writes. */
        close: async (): Promise<void> => {
            shutdown.abort();
            current?.wake();
            await current?.work;
            await writes;
        },
    };
};
