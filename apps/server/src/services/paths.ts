import { isAbsolute, parse, relative, resolve, sep } from "node:path";

import type { Environment } from "../config.js";

/** Keep persistent state outside the application image and backup output outside captured roots. */
export function servicePaths(env: Environment = process.env) {
    const data = resolve(
        env.STASH_DATA_DIR ??
            (env.NODE_ENV === "production" ? "/data" : ".data"),
    );
    const storage = resolve(env.STASH_STORAGE_DIR ?? resolve(data, "storage"));
    const application = resolve(data, "application");
    const backups = resolve(data, "backups");
    const nested = (parent: string, child: string) => {
        const normalizedParent =
            process.platform === "win32" ? parent.toLowerCase() : parent;
        const normalizedChild =
            process.platform === "win32" ? child.toLowerCase() : child;
        const fromParent = relative(normalizedParent, normalizedChild);

        return (
            fromParent === "" ||
            (!isAbsolute(fromParent) &&
                fromParent !== ".." &&
                !fromParent.startsWith(`..${sep}`))
        );
    };
    for (const [key, value] of Object.entries({
        STASH_DATA_DIR: env.STASH_DATA_DIR,
        STASH_STORAGE_DIR: env.STASH_STORAGE_DIR,
    }))
        if (value !== undefined && (!value.trim() || value.includes("\0")))
            throw new Error(`Invalid ${key}`);
    if (
        data === parse(data).root ||
        storage === parse(storage).root ||
        nested(storage, backups) ||
        nested(backups, storage) ||
        nested(application, storage) ||
        nested(storage, application)
    )
        throw new Error(
            "Storage, application state and backups must use separate directories",
        );

    return { data, storage, application, backups };
}
