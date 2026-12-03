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

const maximumBytes = 2 * 1024 * 1024;
const validKey =
    /^[a-f0-9]{64}\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.webp$/;

/**
 * Store immutable covers in a tree writable only by the Stash process account.
 * Linux holds directory descriptors during access. Other platforms use pathname checks,
 * which require trusted parent directories to prevent concurrent replacement.
 */
export function createPropertyStorage(root: string) {
    const storageRoot = resolve(root);

    /** Traverse one step at a time, holding each Linux parent open through the operation. */
    const withObjectPath = async <T>(
        key: string,
        create: boolean,
        operation: (path: string) => Promise<T>,
    ): Promise<T> => {
        if (!validKey.test(key))
            throw new Error("property_storage_key_invalid");
        const [owner, filename] = key.split("/");
        const handles: FileHandle[] = [];
        let path = storageRoot;
        try {
            for (const segment of [null, "property-covers", owner]) {
                // The storage root and Linux directory descriptors are resolved at runtime.
                if (segment !== null)
                    path = join(/* turbopackIgnore: true */ path, segment);
                if (create) {
                    // A configured root may be new. Descendants are created individually under a verified parent.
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

                // With a held directory descriptor, changing an ancestor cannot retarget a descendant operation.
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
        read: (key: string): Promise<Buffer> =>
            withObjectPath(key, false, async (path) => {
                // Some hosts lack O_NOFOLLOW. Verify the final entry before and after opening it.
                const expected = await lstat(path);
                if (!expected.isFile() || expected.size > maximumBytes)
                    throw new Error("property_storage_object_invalid");
                const file = await open(
                    path,
                    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
                );
                try {
                    const info = await file.stat();
                    if (
                        !info.isFile() ||
                        info.size > maximumBytes ||
                        info.dev !== expected.dev ||
                        info.ino !== expected.ino
                    )
                        throw new Error("property_storage_object_invalid");

                    return await file.readFile();
                } finally {
                    await file.close();
                }
            }),
        write: (key: string, bytes: Buffer): Promise<void> =>
            withObjectPath(key, true, async (path) => {
                if (!bytes.length || bytes.length > maximumBytes)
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
                    // Linking publishes complete bytes atomically without replacing an existing key.
                    await link(temporary, path);
                } finally {
                    await unlink(temporary);
                }
            }),
        async remove(key: string): Promise<void> {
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
}

export function propertyStorage() {
    return createPropertyStorage(
        process.env.STASH_STORAGE_DIR ?? ".data/storage",
    );
}
