import { access } from "node:fs/promises";
import { platform, release } from "node:os";

import { metadataSchema, type ProMetadata } from "./contracts.js";
import { cancelled, ProError } from "./errors.js";

/** Source values come from the build manifest; PostgreSQL version from a live probe. */
export function createMetadataProvider(options: {
    sourceVersion: string;
    sourceCommit: string;
    postgresVersion: (signal: AbortSignal) => Promise<string>;
    isDocker?: boolean;
}): (signal: AbortSignal) => Promise<ProMetadata> {
    return async (signal) => {
        cancelled(signal);
        let isDocker = options.isDocker;
        if (isDocker === undefined) {
            try {
                await access("/.dockerenv");
                isDocker = true;
            } catch {
                isDocker = false;
            }
        }
        const value = metadataSchema.safeParse({
            isDocker,
            os: platform(),
            osVersion: release(),
            sourceVersion: options.sourceVersion,
            sourceCommit: options.sourceCommit,
            postgresVersion: await options.postgresVersion(signal),
        });
        cancelled(signal);
        if (!value.success) throw new ProError("invalid_request");

        return value.data;
    };
}
