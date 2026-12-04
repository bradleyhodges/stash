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

const stateSchema = z.strictObject({
    version: z.literal(1),
    localId: z.string().min(1).max(100),
    instanceId: z.string().min(1).max(100),
    request: remoteReserveRequest,
    backupId: remoteId.nullable(),
    status: z.enum(["pending", "verifying", "complete", "failed"]),
    failure: z.literal("payload_too_large").optional(),
    retryAt: z.number().int().nonnegative().max(8640000000000000),
});
type UploadState = z.infer<typeof stateSchema>;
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
const failure = (error: unknown) =>
    error instanceof ProError
        ? error
        : error instanceof Error && "code" in error && error.code === "ELOCKED"
          ? new ProError("busy")
          : new ProError("storage_unavailable");

/** Owns only the resumable upload journal; license state and credentials remain in ProService. */
export function createRemoteBackupTransport(
    client: ProClient,
    options: RemoteOptions,
) {
    if (!isAbsolute(options.dataDirectory))
        throw new ProError("storage_unavailable");
    const root = join(options.dataDirectory, PRO_STATE_DIRECTORY),
        directory = join(root, "remote"),
        path = join(directory, "upload.json");
    const clock = options.clock ?? Date.now,
        transferTimeout = options.backupTransferTimeoutMs ?? 120000,
        completionTimeout = options.backupCompletionTimeoutMs ?? 600000;
    if (
        !Number.isSafeInteger(transferTimeout) ||
        transferTimeout < 1 ||
        transferTimeout > 1800000 ||
        !Number.isSafeInteger(completionTimeout) ||
        completionTimeout < 1 ||
        completionTimeout > 1800000
    )
        throw new ProError("invalid_request");
    const wait =
        options.backupPollWait ??
        ((ms: number, signal: AbortSignal) => sleep(ms, undefined, { signal }));
    const fetcher = () => {
        if (!options.fetch) throw new ProError("service_unconfigured");

        return options.fetch;
    };
    async function locked<T>(
        signal: AbortSignal,
        run: (
            read: () => Promise<UploadState | null>,
            write: (state: UploadState) => Promise<void>,
            lockedSignal: AbortSignal,
        ) => Promise<T>,
    ) {
        try {
            await privateDirectory(root);

            return await withBackupLock(directory, signal, async (lockSignal) =>
                run(
                    async () => {
                        const raw = await readPrivateJson(path);
                        if (raw === null) return null;
                        const parsed = stateSchema.safeParse(raw);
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
    }
    async function upload(
        backup: BackupRecord,
        file: string,
        auth: InstanceAuth,
        instanceId: string,
        signal: AbortSignal,
    ): Promise<void> {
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

        // An archive beyond the protocol ceiling needs no reservation or retry state.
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
            // The newly confirmed identity cannot reconcile the previous identity's reservation.
            // Replace only its local journal; the worker still owns expiry and remote cleanup.
            if (
                state &&
                (state.instanceId !== instanceId ||
                    state.request.encryption === "none" ||
                    !state.request.recoveryKeyId)
            )
                state = null;
            if (state && state.retryAt > clock())
                throw new ProError("retry_deferred", state.retryAt - clock());
            if (state && state.localId !== backup.id) {
                if (state.status !== "complete" && state.status !== "failed") {
                    if (!state.backupId) {
                        const previous = await client
                            .reserveBackup(auth, state.request, lockSignal)
                            .catch((error: unknown) => {
                                // Older clients could leave a size rejection pending without a reservation ID.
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
            const timeout = new AbortController(),
                timer = setTimeout(() => timeout.abort(), completionTimeout),
                combined = AbortSignal.any([lockSignal, timeout.signal]);
            async function record(receipt: RemoteStatus) {
                current.status = receipt.status;
                current.retryAt = 0;
                await write(current);
                if (receipt.status === "failed")
                    throw new ProError(
                        receipt.failure ?? "verification_failed",
                    );
            }
            try {
                let receipt: RemoteStatus | undefined;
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
                        // Probe first: the upload may have succeeded before a lost reserve/upload acknowledgment.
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
                if (!current.backupId) throw new ProError("invalid_response");
                while (receipt?.status !== "complete") {
                    cancelled(combined);
                    await withDeadline(
                        (waitSignal) => wait(5000, waitSignal),
                        combined,
                        6000,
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
    }

    return {
        upload,
        async current(auth: InstanceAuth, signal: AbortSignal) {
            return (await client.currentBackup(auth, signal)).backup;
        },
        async download(
            auth: InstanceAuth,
            destination: ArchiveDownloadDestination,
            signal: AbortSignal,
        ) {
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
}
