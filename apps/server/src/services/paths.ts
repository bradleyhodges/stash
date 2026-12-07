import { realpathSync } from "node:fs";
import {
    basename,
    dirname,
    isAbsolute,
    join,
    parse,
    relative,
    resolve,
    sep,
} from "node:path";
import type { Environment } from "../config.js";

export const PRO_STATE_DIRECTORY = "pro";

/**
 * Checks whether a normalized path is within a directory on the current platform.
 *
 * @param parent - The absolute directory path.
 * @param child - The absolute candidate path.
 *
 * @returns Whether the paths are equal or the candidate is a descendant.
 */
export const containsPath = (parent: string, child: string): boolean => {
    const fromParent = relative(parent, child);

    return (
        fromParent === "" ||
        (!isAbsolute(fromParent) &&
            fromParent !== ".." &&
            !fromParent.startsWith(`..${sep}`))
    );
};

/**
 * Resolves filesystem aliases on the existing part of a path.
 *
 * @param path - The path to an existing or planned directory.
 *
 * @returns The canonical ancestor with any uncreated segments appended.
 *
 * @throws If the filesystem cannot be inspected for a reason other than a missing path.
 */
export const canonicalServicePath = (path: string): string => {
    try {
        return realpathSync.native(path);
    } catch (error) {
        // Walk up only for missing paths and retain other filesystem errors
        const parent = dirname(path);
        if (
            !(
                error instanceof Error &&
                "code" in error &&
                error.code === "ENOENT"
            ) ||
            parent === path
        )
            throw error;

        return join(canonicalServicePath(parent), basename(path));
    }
};

interface ServicePaths {
    data: string;
    storage: string;
    application: string;
    backups: string;
}

/**
 * Resolves the separate directories used by application state, storage and backups.
 *
 * @param env - The deployment's data and storage directory settings.
 *
 * @returns The absolute service directories.
 *
 * @throws {Error} If a configured path is invalid or would overlap another service directory.
 */
export const servicePaths = (env: Environment = process.env): ServicePaths => {
    // Use the managed production data mount unless the deployment supplies an override
    const data = resolve(
        env.STASH_DATA_DIR ??
            (env.NODE_ENV === "production" ? "/data" : ".data"),
    );
    const storage = resolve(env.STASH_STORAGE_DIR ?? resolve(data, "storage"));
    const application = resolve(data, "application");
    const backups = resolve(data, "backups");

    // Reject empty settings before any filesystem inspection or service writes
    for (const [key, value] of Object.entries({
        STASH_DATA_DIR: env.STASH_DATA_DIR,
        STASH_STORAGE_DIR: env.STASH_STORAGE_DIR,
    }))
        if (value !== undefined && (!value.trim() || value.includes("\0")))
            throw new Error(`Invalid ${key}`);

    // Compare configured paths and existing filesystem aliases to keep backups outside captured roots
    for (const [dataPath, storagePath, applicationPath, backupsPath] of [
        [data, storage, application, backups],
        [data, storage, application, backups].map(canonicalServicePath),
    ])
        if (
            dataPath === parse(dataPath).root ||
            storagePath === parse(storagePath).root ||
            containsPath(storagePath, backupsPath) ||
            containsPath(backupsPath, storagePath) ||
            containsPath(applicationPath, storagePath) ||
            containsPath(storagePath, applicationPath) ||
            containsPath(applicationPath, backupsPath) ||
            containsPath(backupsPath, applicationPath)
        )
            throw new Error(
                "Storage, application state and backups must use separate directories",
            );

    return { data, storage, application, backups };
};
