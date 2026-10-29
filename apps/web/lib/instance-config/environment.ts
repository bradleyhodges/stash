import "server-only";

import process from "node:process";

import { z } from "zod/v4";

const directorySchema = z.object({
    storageDirectory: z.string().min(1).default("/storage"),
    logsDirectory: z.string().min(1).default("/logs"),
});

/** Explicitly allowlisted runtime details for authenticated administrators. */
export function instanceEnvironment() {
    // Reading these details must not depend on validation of unrelated API keys.
    return directorySchema.parse({
        storageDirectory: process.env.STASH_STORAGE_DIR,
        logsDirectory: process.env.STASH_LOGS_DIR,
    });
}

export type InstanceEnvironment = ReturnType<typeof instanceEnvironment>;
