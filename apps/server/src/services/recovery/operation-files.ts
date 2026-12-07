import { lstat, readdir, rm, statfs } from "node:fs/promises";
import { join } from "node:path";
import { addAbortSignal, type Readable } from "node:stream";
import type { Environment } from "../../config.js";
import { privateDirectory } from "../backups/private-files.js";
import {
    type CapturedRecoveryArchive,
    captureRecoveryArchive,
} from "./capture.js";
import { cleanupRecoveryDatabase } from "./database.js";
import { RecoveryServiceError } from "./service-contract.js";
import { cleanupRecoveryTarget } from "./target.js";

const STORAGE_RESERVE_BYTES = 64 * 1024 ** 2;
const STORAGE_ARCHIVE_MULTIPLIER = 3;
const MAX_RESOURCE_JOURNALS = 20;

/**
 * Reserve capture and decryption headroom before admitting an archive.
 *
 * @param directory - The private directory used for the operation.
 * @param size - The admitted size of the archive.
 *
 * @throws {RecoveryServiceError} If the destination cannot fit the archive and staging reserve.
 */
export const requireRecoverySpace = async (
    directory: string,
    size: number,
): Promise<void> => {
    await privateDirectory(directory);
    const disk = await statfs(directory);

    if (
        disk.bavail * disk.bsize <
        size * STORAGE_ARCHIVE_MULTIPLIER + STORAGE_RESERVE_BYTES
    )
        throw new RecoveryServiceError("storage_unavailable");
};

interface UploadCaptureOptions {
    stream: Readable;
    path: string;
    size: number;
    signal: AbortSignal;
    progress(bytes: number): void;
}

/**
 * Tie the upload stream to the recovery operation's shared cancellation.
 *
 * @param options - The upload body, admitted size, staging path and progress callback.
 *
 * @returns The captured archive after the complete request body is consumed.
 */
export const captureRecoveryUpload = (
    options: UploadCaptureOptions,
): Promise<CapturedRecoveryArchive> => {
    // Dispose of the body if the client disconnected before capture took ownership
    if (options.signal.aborted) {
        options.stream.destroy();
        options.signal.throwIfAborted();
    }

    return captureRecoveryArchive({
        ...options,
        stream: addAbortSignal(options.signal, options.stream),
    });
};

/**
 * Clean only this UUID operation's recorded, ownership-verified PostgreSQL resources.
 *
 * @param directory - The private operation directory holding resource journals.
 * @param env - The configuration used to identify the recovery database cluster.
 *
 * @remarks Retain journals when database cleanup fails so startup can retry.
 */
export const cleanupRecoveryOperation = async (
    directory: string,
    env: Environment,
): Promise<void> => {
    try {
        const root = await lstat(directory);
        if (!root.isDirectory() || root.isSymbolicLink())
            throw new Error("Invalid recovery operation directory");
    } catch (error) {
        if (
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
        )
            return;

        throw error;
    }

    const resources = join(directory, "resources");
    try {
        const root = await lstat(resources);
        if (!root.isDirectory() || root.isSymbolicLink())
            throw new Error("Invalid recovery resources directory");
        const entries = await readdir(resources);
        if (entries.length > MAX_RESOURCE_JOURNALS)
            throw new Error("Recovery resource journal limit exceeded");

        // Route only recognized journal names to their ownership-aware cleanup
        for (const name of entries) {
            const metadataPath = join(resources, name);
            if (/^target-[a-f0-9]{32}\.json$/.test(name))
                await cleanupRecoveryTarget({ metadataPath, env });
            else if (/^database-[a-f0-9]{32}\.json$/.test(name))
                await cleanupRecoveryDatabase({ metadataPath, env });
            else if (
                !/^\.metadata-[a-f0-9-]{36}\.tmp$/.test(name) &&
                !/^\.database-[a-zA-Z0-9]{6}$/.test(name)
            )
                throw new Error("Unknown recovery resource journal");
        }
    } catch (error) {
        if (
            !(
                error instanceof Error &&
                "code" in error &&
                error.code === "ENOENT"
            )
        )
            throw error;
    }

    // Discard staging only after every recorded database resource has been handled
    await rm(directory, { recursive: true, force: true });
};
