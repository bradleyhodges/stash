import "server-only";
import { env } from "@/env";

/** Explicitly allowlisted runtime details for authenticated administrators. */
export function instanceEnvironment() {
    return {
        storageDirectory: env.STASH_STORAGE_DIR,
        logsDirectory: env.STASH_LOGS_DIR,
    };
}

export type InstanceEnvironment = ReturnType<typeof instanceEnvironment>;
