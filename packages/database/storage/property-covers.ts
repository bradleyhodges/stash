import "server-only";

import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
    type FileHandle,
    link,
    lstat,
    mkdir,
    open,
    unlink,
} from "node:fs/promises";
import { join, resolve } from "node:path";

const MAX_COVER_BYTES = 2 * 1024 * 1024;
const DEFAULT_STORAGE_ROOT = ".data/storage";

const COVER_KEY_PATTERN =
    /^[a-f0-9]{64}\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.webp$/;

type PropertyStorage = {
    read(key: string): Promise<Buffer>;
    write(key: string, bytes: Buffer): Promise<void>;
    remove(key: string): Promise<void>;
};

/**
 * Store immutable covers in a tree writable only by the Stash process account.
 * Linux holds directory descriptors during access. Other platforms use pathname checks,
 * which require trusted parent directories to prevent concurrent replacement.
 */
export const createPropertyStorage = (root: string): PropertyStorage => {
    const storageRoot = resolve(root);

    /** Traverse one step at a time, holding each Linux parent open through the operation. */
    const withObjectPath = async <T>(
        key: string,
        create: boolean,
        operation: (path: string) => Promise<T>,
    ): Promise<T> => {
        if (!COVER_KEY_PATTERN.test(key))
            throw new Error("property_storage_key_invalid");

        const [owner, filename] = key.split("/");
        const handles: FileHandle[] = [];
        let path = storageRoot;
        try {
            for (const segment of [null, "property-covers", owner]) {
                // Resolve the storage root and Linux directory descriptors at runtime
                if (segment !== null)
                    path = join(/* turbopackIgnore: true */ path, segment);

                if (create) {
                    // Create each descendant under its verified parent
                    await mkdir(path, {
                        recursive: segment === null,
                        mode: 0o700,
                    }).catch((error: unknown) => {
                        if (
                            !(
                                error instanceof Error &&
                                "code" in error &&
                                error.code === "EEXIST"
                            )
                        )
                            throw error;
                    });
                }

                const expected = await lstat(path);
                if (!expected.isDirectory() || expected.isSymbolicLink())
                    throw new Error("property_storage_directory_invalid");
                if (process.platform !== "linux") continue;

                // Hold the directory descriptor so ancestor replacements cannot retarget the operation
                const opened = await open(
                    /* turbopackIgnore: true */ path,
                    constants.O_RDONLY |
                        constants.O_DIRECTORY |
                        constants.O_NOFOLLOW,
                );
                handles.push(opened);
                const actual = await opened.stat();
                if (actual.dev !== expected.dev || actual.ino !== expected.ino)
                    throw new Error("property_storage_directory_invalid");
                path = `/proc/self/fd/${opened.fd}`;
            }

            return await operation(join(path, filename));
        } finally {
            await Promise.all(handles.map((handle) => handle.close()));
        }
    };

    return {
        /** Reads a regular cover file after verifying its size and identity across the open. */
        read: (key: string): Promise<Buffer> =>
            withObjectPath(key, false, async (path) => {
                // Verify the final entry before and after opening on hosts without O_NOFOLLOW
                const expected = await lstat(path);
                if (!expected.isFile() || expected.size > MAX_COVER_BYTES)
                    throw new Error("property_storage_object_invalid");

                const file = await open(
                    path,
                    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
                );
                try {
                    const info = await file.stat();
                    if (
                        !info.isFile() ||
                        info.size > MAX_COVER_BYTES ||
                        info.dev !== expected.dev ||
                        info.ino !== expected.ino
                    )
                        throw new Error("property_storage_object_invalid");

                    return await file.readFile();
                } finally {
                    await file.close();
                }
            }),
        /** Writes and syncs a private temporary cover before publishing its immutable key. */
        write: (key: string, bytes: Buffer): Promise<void> =>
            withObjectPath(key, true, async (path) => {
                if (!bytes.length || bytes.length > MAX_COVER_BYTES)
                    throw new Error("property_storage_object_too_large");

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
                    // Publish complete bytes atomically and preserve any existing key
                    await link(temporary, path);
                } finally {
                    await unlink(temporary);
                }
            }),
        /** Removes a cover and treats an absent file as already removed. */
        remove: async (key: string): Promise<void> => {
            try {
                await withObjectPath(key, false, unlink);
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
};

/** Opens the cover store under the configured instance storage root. */
export const propertyStorage = (): PropertyStorage =>
    createPropertyStorage(
        process.env.STASH_STORAGE_DIR ?? DEFAULT_STORAGE_ROOT,
    );
