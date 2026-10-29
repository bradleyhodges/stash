import "server-only";

import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, mkdir, open, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const maximumBytes = 2 * 1024 * 1024;
const validKey =
    /^[a-f0-9]{64}\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.webp$/;

/** Private immutable objects; callers authorize the owner before accessing keys. */
export function createPropertyStorage(root: string) {
    const base = resolve(root, "property-covers");
    const pathFor = (key: string) => {
        if (!validKey.test(key))
            throw new Error("property_storage_key_invalid");

        return resolve(base, key);
    };
    async function safeDirectory(path: string, create = false) {
        const directory = dirname(path);
        if (create) await mkdir(directory, { recursive: true, mode: 0o700 });
        const info = await lstat(directory);
        if (!info.isDirectory() || info.isSymbolicLink())
            throw new Error("property_storage_directory_invalid");
    }

    return {
        async read(key: string): Promise<Buffer> {
            const path = pathFor(key);
            await safeDirectory(path);
            const file = await open(
                path,
                constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
            );
            try {
                const info = await file.stat();
                if (!info.isFile() || info.size > maximumBytes)
                    throw new Error("property_storage_object_invalid");

                return await file.readFile();
            } finally {
                await file.close();
            }
        },
        async write(key: string, bytes: Buffer): Promise<void> {
            const path = pathFor(key);
            if (!bytes.length || bytes.length > maximumBytes)
                throw new Error("property_storage_object_too_large");
            await safeDirectory(path, true);
            const temporary = `${path}.${randomUUID()}.tmp`;
            const file = await open(temporary, "wx", 0o600);
            try {
                await file.writeFile(bytes);
                await file.sync();
            } catch (error) {
                await file.close();
                await unlink(temporary);
                throw error;
            }
            await file.close();
            try {
                // Linking publishes complete bytes atomically without replacing an existing key.
                await link(temporary, path);
            } finally {
                await unlink(temporary);
            }
        },
        async remove(key: string): Promise<void> {
            const path = pathFor(key);
            try {
                await safeDirectory(path);
                await unlink(path);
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
        },
    };
}

export function propertyStorage() {
    return createPropertyStorage(
        process.env.STASH_STORAGE_DIR ?? ".data/storage",
    );
}
