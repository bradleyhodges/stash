import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
    chmod,
    lstat,
    mkdir,
    open,
    rename,
    rm,
    statfs,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import lockfile from "proper-lockfile";

export const PRIVATE_JSON_LIMIT = 32_768;
export const BACKUP_STORAGE_CHECK_BYTES = 8 * 1024 ** 2;
const STORAGE_RESERVE_BYTES = 64n * 1024n ** 2n;
const METADATA_READ_ATTEMPTS = 3;
const LOCK_STALE_MS = 120_000;
const LOCK_REFRESH_MS = 10_000;

/** Measure the space available to this process above the backup filesystem reserve. */
const availableBackupSpace = async (directory: string): Promise<bigint> => {
    const { bavail, bsize } = await statfs(directory, { bigint: true });

    return bavail * bsize - STORAGE_RESERVE_BYTES;
};

/**
 * Require disk headroom for an extraction write of a known size.
 *
 * @param directory - The filesystem destination for the extraction.
 * @param bytes - The exact number of bytes requested for the write.
 *
 * @throws {Error} If the write would use the filesystem reserve.
 */
export const checkExtractionSpace = async (
    directory: string,
    bytes: number,
): Promise<void> => {
    if ((await availableBackupSpace(directory)) < BigInt(bytes))
        throw new Error("Insufficient backup extraction space");
};

/**
 * Check available space as a staging stream consumes its write budget.
 *
 * @param directory - The filesystem destination for streamed staging writes.
 *
 * @returns A validator that charges each write and refreshes space at window boundaries.
 */
export const backupWriteBudget = (
    directory: string,
): ((bytes: number) => Promise<void>) => {
    let remaining = 0;

    return async (bytes: number): Promise<void> => {
        if (bytes > remaining) {
            const available = await availableBackupSpace(directory);
            if (available < BigInt(bytes))
                throw new Error("Insufficient disk space to create a backup");

            // Limit the next write window even when there is ample free space
            const window = Math.max(bytes, BACKUP_STORAGE_CHECK_BYTES);
            remaining = available < BigInt(window) ? Number(available) : window;
        }

        remaining -= bytes;
    };
};

/**
 * Prepare a private service directory and reject symbolic-link replacements.
 *
 * @param path - The directory controlled by the backup service.
 *
 * @throws {Error} If the path is unsuitable or cannot be restricted.
 */
export const privateDirectory = async (path: string): Promise<void> => {
    await mkdir(path, { recursive: true, mode: 0o700 });

    // Verify the existing path before applying its private permissions
    const info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink())
        throw new Error("Invalid backup directory");

    await chmod(path, 0o700);
};

/**
 * Read bounded JSON through a verified file handle.
 *
 * @param path - The private metadata file to read.
 * @param missing - The value to return when the file does not exist.
 *
 * @returns The parsed metadata or the caller's missing-file value.
 *
 * @throws {Error} If the file is invalid, unstable or unreadable.
 */
export const readPrivateJson = async (
    path: string,
    missing: null | symbol = null,
): Promise<unknown | null> => {
    try {
        for (let attempt = 0; attempt < METADATA_READ_ATTEMPTS; attempt++) {
            // Reject unsupported paths before opening the small metadata file
            const expected = await lstat(path);
            if (
                !expected.isFile() ||
                expected.isSymbolicLink() ||
                expected.size > PRIVATE_JSON_LIMIT
            )
                throw new Error("Invalid backup metadata file");

            const file = await open(
                path,
                constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
            );
            try {
                const actual = await file.stat();
                if (!actual.isFile() || actual.size > PRIVATE_JSON_LIMIT)
                    throw new Error("Invalid backup metadata file");

                // Retry when an atomic rename replaced the file between lstat and open
                if (actual.dev !== expected.dev || actual.ino !== expected.ino)
                    continue;

                // Read at most one byte past the limit to detect growth after stat
                const buffer = Buffer.alloc(PRIVATE_JSON_LIMIT + 1);
                let length = 0;
                while (length < buffer.length) {
                    const { bytesRead } = await file.read(
                        buffer,
                        length,
                        buffer.length - length,
                        length,
                    );
                    if (!bytesRead) break;
                    length += bytesRead;
                }
                if (length > PRIVATE_JSON_LIMIT)
                    throw new Error("Backup metadata limit exceeded");

                return JSON.parse(buffer.subarray(0, length).toString("utf8"));
            } finally {
                await file.close();
            }
        }

        throw new Error("Backup metadata changed while opening");
    } catch (error) {
        if (
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
        )
            return missing;

        throw error;
    }
};

/**
 * Flush a directory entry after publishing a backup or metadata file.
 *
 * @param directory - The parent directory of the published path.
 *
 * @remarks Windows does not support this directory-handle sync.
 */
export const syncDirectory = async (directory: string): Promise<void> => {
    if (process.platform === "win32") return;

    const handle = await open(directory, "r");
    try {
        await handle.sync();
    } finally {
        await handle.close();
    }
};

/**
 * Publish complete metadata atomically while the caller holds the writer lock.
 *
 * @param path - The final private metadata path.
 * @param value - A JSON-serializable metadata record within the size limit.
 * @param signal - The writer operation's cancellation signal.
 *
 * @throws {Error} If the record cannot be written, published or cleaned up.
 */
export const writePrivateJson = async (
    path: string,
    value: unknown,
    signal?: AbortSignal,
): Promise<void> => {
    signal?.throwIfAborted();
    const bytes = Buffer.from(JSON.stringify(value));
    if (bytes.length > PRIVATE_JSON_LIMIT)
        throw new Error("Backup metadata limit exceeded");

    // Stage and sync the contents before replacing the published file
    const temporary = join(dirname(path), `.metadata-${randomUUID()}.tmp`);
    let outcome: { ok: true } | { ok: false; error: unknown };
    try {
        const file = await open(temporary, "wx", 0o600);
        try {
            await file.writeFile(bytes);
            await file.sync();
        } finally {
            await file.close();
        }

        signal?.throwIfAborted();
        await rename(temporary, path);
        await syncDirectory(dirname(path));
        outcome = { ok: true };
    } catch (error) {
        outcome = { ok: false, error };
    }

    // Preserve the original failure if removing the temporary name also fails
    try {
        await rm(temporary, { force: true });
    } catch (error) {
        throw new AggregateError(
            [...(outcome.ok ? [] : [outcome.error]), error],
            "Incomplete backup metadata could not be removed",
        );
    }

    if (!outcome.ok) throw outcome.error;
};

/**
 * Serialize archive, settings and key writes across processes.
 *
 * @param directory - The private backup directory holding the writer lock.
 * @param signal - Optional caller cancellation, combined with lock loss.
 * @param operation - Receives cancellation and a separate way to check ownership.
 *
 * @returns The result of the protected operation.
 *
 * @throws {Error} If locking, protected work or lock release fails.
 */
export const withBackupLock = async <T>(
    directory: string,
    signal: AbortSignal | undefined,
    operation: (signal: AbortSignal, ownsLock: () => boolean) => Promise<T>,
): Promise<T> => {
    signal?.throwIfAborted();
    await privateDirectory(directory);

    // Acquire the cross-process writer lease before running any mutation
    const compromised = new AbortController();
    const release = await lockfile.lock(directory, {
        lockfilePath: join(directory, ".operation.lock"),
        realpath: true,
        retries: 0,
        stale: LOCK_STALE_MS,
        update: LOCK_REFRESH_MS,
        onCompromised: () => compromised.abort(new Error("Backup lock lost")),
    });
    const combined = AbortSignal.any([
        compromised.signal,
        ...(signal ? [signal] : []),
    ]);
    let outcome: { ok: true; value: T } | { ok: false; error: unknown };
    try {
        combined.throwIfAborted();
        // Keep ownership observable if caller cancellation precedes lock loss
        outcome = {
            ok: true,
            value: await operation(combined, () => !compromised.signal.aborted),
        };
        combined.throwIfAborted();
    } catch (error) {
        outcome = { ok: false, error };
    }

    // A compromised lease no longer belongs to the current operation
    if (!compromised.signal.aborted) {
        try {
            await release();
        } catch (error) {
            throw new AggregateError(
                [...(outcome.ok ? [] : [outcome.error]), error],
                "Backup lock could not be released",
            );
        }
    }

    if (!outcome.ok) throw outcome.error;

    return outcome.value;
};
