import "server-only";

import process from "node:process";
import { z } from "zod/v4";

const DIRECTORY_SCHEMA = z.object({
    storageDirectory: z.string().min(1).default("/storage"),
    logsDirectory: z.string().min(1).default("/logs"),
});

export type InstanceEnvironment = z.infer<typeof DIRECTORY_SCHEMA>;

/** Explicitly allowlisted runtime details for authenticated administrators. */
export const instanceEnvironment = (): InstanceEnvironment =>
    // Read path settings independently of unrelated credential validation
    DIRECTORY_SCHEMA.parse({
        storageDirectory: process.env.STASH_STORAGE_DIR,
        logsDirectory: process.env.STASH_LOGS_DIR,
    });
