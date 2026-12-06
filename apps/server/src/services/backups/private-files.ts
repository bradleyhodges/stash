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
const storageReserveBytes = 64n * 1024n ** 2n;

/** Measure the space available to this process above the backup filesystem reserve. */
const availableBackupSpace = async (directory: string): Promise<bigint> => {
    const { bavail, bsize } = await statfs(directory, { bigint: true });
    return bavail * bsize - storageReserveBytes;
};

/** Require disk headroom for an extraction write of a known size. */
export const checkExtractionSpace = async (
    directory: string,
    bytes: number,
): Promise<void> => {
    if ((await availableBackupSpace(directory)) < BigInt(bytes))
        throw new Error("Insufficient backup extraction space");
};

/** Recheck available space as a staging stream consumes its write budget. */
export const backupWriteBudget = (
    directory: string,
): ((bytes: number) => Promise<void>) => {
    let remaining = 0;

    return async (bytes: number): Promise<void> => {
        if (bytes > remaining) {
            const available = await availableBackupSpace(directory);
            if (available < BigInt(bytes))
                throw new Error("Insufficient disk space to create a backup");

            // Limit the next write window even when the filesystem has ample space.
            const window = Math.max(bytes, BACKUP_STORAGE_CHECK_BYTES);
            remaining = available < BigInt(window) ? Number(available) : window;
        }

        remaining -= bytes;
    };
};

/** Restrict each service-owned directory and reject symbolic-link replacements. */
export async function privateDirectory(path: string): Promise<void> {
    await mkdir(path, { recursive: true, mode: 0o700 });
    const info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink())
        throw new Error("Invalid backup directory");
    await chmod(path, 0o700);
}

/** Read bounded JSON through a verified file handle, with an optional missing-file sentinel. */
export const readPrivateJson = async (
    path: string,
    missing: null | symbol = null,
): Promise<unknown | null> => {
    try {
        for (let attempt = 0; attempt < 3; attempt++) {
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

                // An atomic rename can publish a complete replacement while the file opens.
                if (actual.dev !== expected.dev || actual.ino !== expected.ino)
                    continue;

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

export async function syncDirectory(directory: string): Promise<void> {
    if (process.platform === "win32") return;
    const handle = await open(directory, "r");
    try {
        await handle.sync();
    } finally {
        await handle.close();
    }
}

/** Publish complete metadata atomically while the caller holds its writer lock. */
export const writePrivateJson = async (
    path: string,
    value: unknown,
    signal?: AbortSignal,
): Promise<void> => {
    signal?.throwIfAborted();
    const bytes = Buffer.from(JSON.stringify(value));
    if (bytes.length > PRIVATE_JSON_LIMIT)
        throw new Error("Backup metadata limit exceeded");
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

/** Serialize backup publication/settings/key changes across processes and abort on lock loss. */
export async function withBackupLock<T>(
    directory: string,
    signal: AbortSignal | undefined,
    operation: (signal: AbortSignal, ownsLock: () => boolean) => Promise<T>,
): Promise<T> {
    signal?.throwIfAborted();
    await privateDirectory(directory);
    const compromised = new AbortController();
    const release = await lockfile.lock(directory, {
        lockfilePath: join(directory, ".operation.lock"),
        realpath: true,
        retries: 0,
        stale: 120_000,
        update: 10_000,
        onCompromised: () => compromised.abort(new Error("Backup lock lost")),
    });
    const combined = AbortSignal.any([
        compromised.signal,
        ...(signal ? [signal] : []),
    ]);
    let outcome: { ok: true; value: T } | { ok: false; error: unknown };
    try {
        combined.throwIfAborted();
        // AbortSignal.any retains only its first reason. Ownership must remain observable
        // independently when user cancellation precedes a later lease compromise.
        outcome = {
            ok: true,
            value: await operation(combined, () => !compromised.signal.aborted),
        };
        combined.throwIfAborted();
    } catch (error) {
        outcome = { ok: false, error };
    }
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
}
