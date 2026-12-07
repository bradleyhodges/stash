import { access } from "node:fs/promises";
import { platform, release } from "node:os";
import { metadataSchema, type ProMetadata } from "./contracts.js";
import { cancelled, ProError } from "./errors.js";

const DOCKER_MARKER_PATH = "/.dockerenv";

interface MetadataOptions {
    sourceVersion: string;
    sourceCommit: string;
    postgresVersion: (signal: AbortSignal) => Promise<string>;
    isDocker?: boolean;
}

type MetadataProvider = (signal: AbortSignal) => Promise<ProMetadata>;

/**
 * Creates a provider for build, platform and PostgreSQL metadata.
 *
 * @param options - Build metadata and an adapter for probing the live database version.
 *
 * @returns A provider that validates metadata when Pro requests it.
 */
export const createMetadataProvider =
    (options: MetadataOptions): MetadataProvider =>
    async (signal: AbortSignal): Promise<ProMetadata> => {
        cancelled(signal);

        // Prefer an explicit deployment marker and otherwise inspect the runtime
        let isDocker = options.isDocker;
        if (isDocker === undefined) {
            try {
                await access(DOCKER_MARKER_PATH);
                isDocker = true;
            } catch {
                isDocker = false;
            }
        }

        // Validate the full payload after probing the database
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
