import { createWriteStream } from "node:fs";
import { lstat, readdir, rm, statfs } from "node:fs/promises";
import { join } from "node:path";
import { type Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

import type { Environment } from "../../config.js";
import { privateDirectory } from "../backups/private-files.js";
import { cleanupRecoveryDatabase } from "./database.js";
import { RecoveryServiceError } from "./service-contract.js";
import { cleanupRecoveryTarget } from "./target.js";

/** Reserve capture/decryption headroom; extraction also enforces its own evolving free-space budget. */
export const requireRecoverySpace = async (
    directory: string,
    size: number,
): Promise<void> => {
    await privateDirectory(directory);
    const disk = await statfs(directory);
    if (disk.bavail * disk.bsize < size * 3 + 64 * 1024 ** 2)
        throw new RecoveryServiceError("storage_unavailable");
};

/** Stream exactly the admitted size into one exclusive private file, with backpressure and cancellation. */
export const captureRecoveryUpload = async (options: {
    stream: Readable;
    path: string;
    size: number;
    signal: AbortSignal;
    progress(bytes: number): void;
}): Promise<void> => {
    let received = 0;
    await pipeline(
        options.stream,
        new Transform({
            transform(chunk: Buffer, _encoding, done) {
                received += chunk.length;
                if (received > options.size)
                    return done(new RecoveryServiceError("too_large"));
                options.progress(received);
                done(null, chunk);
            },
        }),
        createWriteStream(options.path, {
            flags: "wx",
            mode: 0o600,
            flush: true,
        }),
        { signal: options.signal },
    );
    if (received !== options.size)
        throw new RecoveryServiceError("invalid_backup");
};

/**
 * Clean only this UUID operation's recorded, ownership-verified PostgreSQL resources.
 * Never discard their journals if database cleanup fails; restart must be able to retry.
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
        if (entries.length > 20)
            throw new Error("Recovery resource journal limit exceeded");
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
    await rm(directory, { recursive: true, force: true });
};
