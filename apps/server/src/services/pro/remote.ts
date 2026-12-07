import { randomUUID } from "node:crypto";
import { isAbsolute, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { type BackupRecord, backupSchema } from "../backups/contracts.js";
import {
    privateDirectory,
    readPrivateJson,
    withBackupLock,
    writePrivateJson,
} from "../backups/private-files.js";
import { PRO_STATE_DIRECTORY } from "../paths.js";
import type { ProClient } from "./client.js";
import type { InstanceAuth } from "./contracts.js";
import { withDeadline } from "./deadline.js";
import { cancelled, ProError, safeError } from "./errors.js";
import {
    MAX_REMOTE_BYTES,
    type RemoteBackup,
    type RemoteStatus,
    remoteId,
    remoteReserveRequest,
} from "./remote-contracts.js";
import {
    type ArchiveDownloadDestination,
    downloadArchive,
    uploadArchive,
    validateSignedUrl,
} from "./remote-streams.js";

const DEFAULT_TRANSFER_TIMEOUT_MS = 120_000;
const DEFAULT_COMPLETION_TIMEOUT_MS = 600_000;
const MAX_BACKUP_TIMEOUT_MS = 1_800_000;
const COMPLETION_POLL_INTERVAL_MS = 5_000;
const COMPLETION_POLL_TIMEOUT_MS = 6_000;

const UPLOAD_STATE_SCHEMA = z.strictObject({
    version: z.literal(1),
    localId: z.string().min(1).max(100),
    instanceId: z.string().min(1).max(100),
    request: remoteReserveRequest,
    backupId: remoteId.nullable(),
    status: z.enum(["pending", "verifying", "complete", "failed"]),
    failure: z.literal("payload_too_large").optional(),
    retryAt: z.number().int().nonnegative().max(8_640_000_000_000_000),
});

type UploadState = z.infer<typeof UPLOAD_STATE_SCHEMA>;

export interface RemoteOptions {
    dataDirectory: string;
    fetch?: typeof fetch;
    clock?: () => number;
    backupTransferTimeoutMs?: number;
    backupCompletionTimeoutMs?: number;
    /** Injectable clock wait for deterministic tests; production waits at least five seconds. */
    backupPollWait?: (
        milliseconds: number,
        signal: AbortSignal,
    ) => Promise<void>;
}

interface RemoteBackupTransport {
    upload: (
        backup: BackupRecord,
        file: string,
        auth: InstanceAuth,
        instanceId: string,
        signal: AbortSignal,
    ) => Promise<void>;
    current(
        auth: InstanceAuth,
        signal: AbortSignal,
    ): Promise<RemoteBackup | null>;
    download(
        auth: InstanceAuth,
        destination: ArchiveDownloadDestination,
        signal: AbortSignal,
    ): Promise<RemoteBackup>;
}

/** Preserve application errors and translate journal contention into the public busy status. */
const failure = (error: unknown): ProError =>
    error instanceof ProError
        ? error
        : error instanceof Error && "code" in error && error.code === "ELOCKED"
          ? new ProError("busy")
          : new ProError("storage_unavailable");

/**
 * Manage authenticated remote archive transfers and a private resumable upload journal.
 *
 * @param client - The fixed-origin client for authenticated backup requests.
 * @param options - The durable state root, signed-transfer transport and timeout settings.
 *
 * @returns Operations for uploading, finding and downloading a remote archive.
 *
 * @throws {ProError} If the state path or configured timeout is invalid.
 */
export const createRemoteBackupTransport = (
    client: ProClient,
    options: RemoteOptions,
): RemoteBackupTransport => {
    if (!isAbsolute(options.dataDirectory))
        throw new ProError("storage_unavailable");
    const root = join(options.dataDirectory, PRO_STATE_DIRECTORY);
    const directory = join(root, "remote");
    const path = join(directory, "upload.json");
    const clock = options.clock ?? Date.now;
    const transferTimeout =
        options.backupTransferTimeoutMs ?? DEFAULT_TRANSFER_TIMEOUT_MS;
    const completionTimeout =
        options.backupCompletionTimeoutMs ?? DEFAULT_COMPLETION_TIMEOUT_MS;

    if (
        !Number.isSafeInteger(transferTimeout) ||
        transferTimeout < 1 ||
        transferTimeout > MAX_BACKUP_TIMEOUT_MS ||
        !Number.isSafeInteger(completionTimeout) ||
        completionTimeout < 1 ||
        completionTimeout > MAX_BACKUP_TIMEOUT_MS
    )
        throw new ProError("invalid_request");
    const wait =
        options.backupPollWait ??
        ((ms: number, signal: AbortSignal) => sleep(ms, undefined, { signal }));

    /** Require the instance transport so signed transfers use the configured connection policy. */
    const fetcher = (): typeof fetch => {
        if (!options.fetch) throw new ProError("service_unconfigured");

        return options.fetch;
    };

    /** Limit journal reads and writes to the lifetime of a single cancellable filesystem lock. */
    const locked = async <T>(
        signal: AbortSignal,
        run: (
            read: () => Promise<UploadState | null>,
            write: (state: UploadState) => Promise<void>,
            lockedSignal: AbortSignal,
        ) => Promise<T>,
    ): Promise<T> => {
        try {
            await privateDirectory(root);

            return await withBackupLock(directory, signal, async (lockSignal) =>
                run(
                    async () => {
                        const raw = await readPrivateJson(path);
                        if (raw === null) return null;
                        const parsed = UPLOAD_STATE_SCHEMA.safeParse(raw);
                        if (!parsed.success)
                            throw new ProError("storage_unavailable");

                        return parsed.data;
                    },
                    async (state) => {
                        cancelled(lockSignal);
                        await writePrivateJson(path, state);
                    },
                    lockSignal,
                ),
            );
        } catch (error) {
            if (signal.aborted) throw new ProError("cancelled");
            throw failure(error);
        }
    };

    /** Reconcile any active reservation, then upload an encrypted archive and await hosted verification. */
    const upload = async (
        backup: BackupRecord,
        file: string,
        auth: InstanceAuth,
        instanceId: string,
        signal: AbortSignal,
    ): Promise<void> => {
        const parsed = backupSchema.safeParse(backup);
        if (!parsed.success) throw new ProError("backup_invalid");
        const {
            size,
            sha256,
            sha512,
            encryption,
            recoveryKeyId,
            appVersion,
            sourceCommit,
            postgresVersion,
        } = parsed.data;
        if (encryption === "none" || !recoveryKeyId)
            throw new ProError("backup_encryption_required");

        // Reject oversized archives before creating a reservation or retry state
        if (size > MAX_REMOTE_BYTES) throw new ProError("payload_too_large");

        fetcher();
        const metadata = {
            apiVersion: "1" as const,
            size,
            ...(sha512 !== undefined ? { sha512 } : { sha256 }),
            encryption,
            recoveryKeyId,
            archiveFormat: 1 as const,
            appVersion,
            sourceCommit,
            postgresVersion,
        };
        if (
            !remoteReserveRequest.safeParse({
                ...metadata,
                requestId: randomUUID(),
            }).success
        )
            throw new ProError("backup_invalid");

        await locked(signal, async (read, write, lockSignal) => {
            let state = await read();

            // Replace stale local journals without assuming ownership of the previous identity's remote archive
            if (
                state &&
                (state.instanceId !== instanceId ||
                    state.request.encryption === "none" ||
                    !state.request.recoveryKeyId)
            )
                state = null;
            if (state && state.retryAt > clock())
                throw new ProError("retry_deferred", state.retryAt - clock());

            // Resolve another local archive's reservation before claiming the upload slot
            if (state && state.localId !== backup.id) {
                if (state.status !== "complete" && state.status !== "failed") {
                    if (!state.backupId) {
                        const previous = await client
                            .reserveBackup(auth, state.request, lockSignal)
                            .catch((error: unknown) => {
                                // Older clients could leave a size rejection pending without a reservation ID
                                if (
                                    error instanceof ProError &&
                                    error.code === "payload_too_large"
                                )
                                    return null;
                                throw error;
                            });
                        if (previous) {
                            state.backupId = previous.backupId;
                            state.status = previous.status;
                            await write(state);
                        } else {
                            state.status = "failed";
                        }
                    }
                    if (state.backupId) {
                        const previous = await client.backupStatus(
                            auth,
                            state.backupId,
                            lockSignal,
                        );
                        state.status = previous.status;
                        await write(state);
                    }
                    if (
                        state.status !== "complete" &&
                        state.status !== "failed"
                    )
                        throw new ProError("backup_conflict");
                }
                state = null;
            }

            // Preserve the request ID across retries and freeze the captured metadata before network activity
            if (state) {
                const savedRequest = state.request;
                const same = Object.entries(metadata).every(
                    ([key, value]) =>
                        savedRequest[key as keyof typeof metadata] === value,
                );
                if (!same) throw new ProError("backup_conflict");
            } else {
                state = {
                    version: 1,
                    localId: backup.id,
                    instanceId,
                    request: { ...metadata, requestId: randomUUID() },
                    backupId: null,
                    status: "pending",
                    retryAt: 0,
                };
                await write(state);
            }

            const current = state;
            if (current.status === "complete") return;
            if (current.status === "failed")
                throw new ProError(current.failure ?? "verification_failed");
            const timeout = new AbortController();
            const timer = setTimeout(() => timeout.abort(), completionTimeout);
            const combined = AbortSignal.any([lockSignal, timeout.signal]);

            /** Persist progress before propagating a verification failure to the caller. */
            const record = async (receipt: RemoteStatus): Promise<void> => {
                current.status = receipt.status;
                current.retryAt = 0;
                await write(current);
                if (receipt.status === "failed")
                    throw new ProError(
                        receipt.failure ?? "verification_failed",
                    );
            };

            try {
                let receipt: RemoteStatus | undefined;

                // Recover a completed or verifying upload first so retries can skip the signed PUT
                if (current.backupId) {
                    try {
                        receipt = await client.completeBackup(
                            auth,
                            current.backupId,
                            combined,
                        );
                        await record(receipt);
                    } catch (error) {
                        if (
                            !(error instanceof ProError) ||
                            error.code !== "upload_incomplete"
                        )
                            throw error;
                    }
                }

                if (!receipt) {
                    const reservation = await client.reserveBackup(
                        auth,
                        current.request,
                        combined,
                    );
                    current.backupId = reservation.backupId;
                    current.status = reservation.status;
                    await write(current);
                    if (reservation.status === "failed") {
                        current.status = "failed";
                        await write(current);
                        throw new ProError("verification_failed");
                    }
                    if (reservation.status === "pending") {
                        const grant = reservation.upload;
                        if (
                            !grant ||
                            grant.headers["Content-Length"] !==
                                String(backup.size)
                        )
                            throw new ProError("invalid_response");
                        const url = validateSignedUrl(
                            grant.url,
                            reservation.backupId,
                            "upload",
                            grant.expiresAt,
                            clock(),
                        );

                        // Probe again after a recovered reservation in case the previous signed PUT succeeded
                        try {
                            receipt = await client.completeBackup(
                                auth,
                                current.backupId,
                                combined,
                            );
                            await record(receipt);
                        } catch (error) {
                            if (
                                !(error instanceof ProError) ||
                                error.code !== "upload_incomplete"
                            )
                                throw error;
                        }
                        if (!receipt) {
                            await uploadArchive(
                                fetcher(),
                                url,
                                file,
                                backup,
                                combined,
                                transferTimeout,
                            );
                            receipt = await client.completeBackup(
                                auth,
                                current.backupId,
                                combined,
                            );
                            await record(receipt);
                        }
                    } else {
                        receipt = await client.backupStatus(
                            auth,
                            current.backupId,
                            combined,
                        );
                        await record(receipt);
                    }
                }

                // Accept the remote backup only after hosted verification completes
                if (!current.backupId) throw new ProError("invalid_response");
                while (receipt?.status !== "complete") {
                    cancelled(combined);
                    await withDeadline(
                        (waitSignal) =>
                            wait(COMPLETION_POLL_INTERVAL_MS, waitSignal),
                        combined,
                        COMPLETION_POLL_TIMEOUT_MS,
                    );
                    cancelled(combined);
                    receipt = await client.backupStatus(
                        auth,
                        current.backupId,
                        combined,
                    );
                    await record(receipt);
                }
            } catch (raw) {
                const error = lockSignal.aborted
                    ? new ProError("cancelled")
                    : timeout.signal.aborted
                      ? new ProError("request_timeout")
                      : safeError(raw);
                if (
                    error.code === "verification_failed" ||
                    error.code === "upload_expired" ||
                    error.code === "payload_too_large"
                ) {
                    current.status = "failed";
                }
                if (error.code === "payload_too_large")
                    current.failure = error.code;
                if (error.retryable)
                    current.retryAt = clock() + error.retryAfterMs;
                if (!lockSignal.aborted) await write(current);
                throw error;
            } finally {
                clearTimeout(timer);
                timeout.abort();
            }
        });
    };

    return {
        upload,
        /** Fetch the latest authenticated archive metadata, if the instance has a remote backup. */
        current: async (
            auth: InstanceAuth,
            signal: AbortSignal,
        ): Promise<RemoteBackup | null> =>
            (await client.currentBackup(auth, signal)).backup,

        /** Bind the separately authenticated download grant to current backup metadata before opening the stream. */
        download: async (
            auth: InstanceAuth,
            destination: ArchiveDownloadDestination,
            signal: AbortSignal,
        ): Promise<RemoteBackup> => {
            try {
                const fetch = fetcher();
                const current = (await client.currentBackup(auth, signal))
                    .backup;
                if (!current) throw new ProError("data_unavailable");
                const grant = await client.downloadBackup(auth, signal);
                if (grant.backupId !== current.backupId)
                    throw new ProError("backup_conflict");

                const url = validateSignedUrl(
                    grant.url,
                    current.backupId,
                    "download",
                    grant.expiresAt,
                    clock(),
                );
                await downloadArchive(
                    fetch,
                    url,
                    destination,
                    current,
                    signal,
                    transferTimeout,
                );

                return current;
            } catch (error) {
                if (signal.aborted) throw new ProError("cancelled");
                throw failure(error);
            }
        },
    };
};
