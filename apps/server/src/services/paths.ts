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

/** Compare normalized, absolute paths with the filesystem's platform case convention. */
export const containsPath = (parent: string, child: string): boolean => {
    const fromParent = relative(parent, child);
    return (
        fromParent === "" ||
        (!isAbsolute(fromParent) &&
            fromParent !== ".." &&
            !fromParent.startsWith(`..${sep}`))
    );
};

/** Resolve existing ancestors even when the application has yet to create the final directory. */
export const canonicalServicePath = (path: string): string => {
    try {
        return realpathSync.native(path);
    } catch (error) {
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

/** Keep persistent state outside the application image and backup output outside captured roots. */
export const servicePaths = (env: Environment = process.env) => {
    const data = resolve(
        env.STASH_DATA_DIR ??
            (env.NODE_ENV === "production" ? "/data" : ".data"),
    );
    const storage = resolve(env.STASH_STORAGE_DIR ?? resolve(data, "storage"));
    const application = resolve(data, "application");
    const backups = resolve(data, "backups");
    for (const [key, value] of Object.entries({
        STASH_DATA_DIR: env.STASH_DATA_DIR,
        STASH_STORAGE_DIR: env.STASH_STORAGE_DIR,
    }))
        if (value !== undefined && (!value.trim() || value.includes("\0")))
            throw new Error(`Invalid ${key}`);
    // Check both configuration spelling and existing aliases before any service writes below them.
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
