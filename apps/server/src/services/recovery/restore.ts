import { lstat } from "node:fs/promises";
import { join } from "node:path";

import {
    migrateDatabase,
    migrationManifest,
} from "@repo/database/scripts/migrations.mjs";

import type { Environment } from "../../config.js";
import {
    type BackupRecord,
    instanceSecretsSchema,
} from "../backups/contracts.js";
import { validateDatabaseDump } from "../backups/database.js";
import { readPrivateJson } from "../backups/private-files.js";
import type { BackupServiceOptions } from "../backups/service.js";
import {
    type RecoveryDatabaseCandidate,
    readRecoveryDatabase,
    restoreRecoveryDatabase,
} from "./database.js";
import { prepareRecovery } from "./prepare.js";
import { promoteRecovery } from "./promote.js";
import { reconstructRecoveryDataInTransaction } from "./reconstruct.js";
import { recoveryCredentialTransform } from "./rekey.js";
import { finalizeRecoveryStateInTransaction } from "./state.js";
import {
    createRecoveryTarget,
    type RecoveryTarget,
    withRecoveryTarget,
} from "./target.js";

/** Empty archive roots mean empty replacement directories, never an inferred host path. */
const archiveRoot = async (path: string): Promise<string | null> => {
    try {
        const entry = await lstat(path);
        if (!entry.isDirectory() || entry.isSymbolicLink())
            throw new Error("Invalid recovery archive root");
        return path;
    } catch (error) {
        if (
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
        )
            return null;
        throw error;
    }
};

/**
 * Authenticate an archive, reconstruct its data through installed schemas, and
 * promote only the independently validated result. Archived executable database
 * objects never run with owner authority or become part of the live database.
 * Caller serializes recovery and retains the workspace if resource cleanup fails.
 */
export const restoreArchive = async (options: {
    id: string;
    source: string;
    directory: string;
    encryptionKey: string;
    expected?: Pick<BackupRecord, "sha256" | "size" | "encryption">;
    env: Environment;
    signal: AbortSignal;
    snapshot: BackupServiceOptions["snapshot"];
    restoring(): Promise<void>;
    committing(): Promise<void>;
}): Promise<{ cleanupRequired: boolean }> => {
    let prepared: Awaited<ReturnType<typeof prepareRecovery>> | undefined;
    let candidate: RecoveryDatabaseCandidate | undefined;
    let target: RecoveryTarget | undefined;
    let failure: unknown;
    try {
        prepared = await prepareRecovery({
            source: options.source,
            workDirectory: options.directory,
            key: options.encryptionKey,
            expected: options.expected,
            signal: options.signal,
            validateDump: (input, workingDirectory, signal) =>
                validateDatabaseDump({
                    input,
                    workingDirectory,
                    signal,
                    env: options.env,
                }),
        });
        const secrets = instanceSecretsSchema.parse(
            await readPrivateJson(join(prepared.directory, "instance.json")),
        );
        const transformRow = recoveryCredentialTransform(
            secrets.encryptionKey,
            options.env.STASH_ENCRYPTION_KEY ?? "",
        );
        const installed = await migrationManifest();
        const resources = join(options.directory, "resources");
        candidate = await restoreRecoveryDatabase({
            input: join(prepared.directory, "database.dump"),
            workingDirectory: resources,
            env: options.env,
            signal: options.signal,
            expectedMigrations: installed,
        });
        target = await createRecoveryTarget({
            workingDirectory: resources,
            migrations: candidate.migrations,
            env: options.env,
            signal: options.signal,
        });
        const sourceMetadata = candidate.metadataPath;
        await withRecoveryTarget(
            {
                metadataPath: target.metadataPath,
                env: options.env,
                signal: options.signal,
            },
            async ({ client, signal }) => {
                await client.query("BEGIN");
                try {
                    await readRecoveryDatabase(
                        {
                            metadataPath: sourceMetadata,
                            env: options.env,
                            signal,
                            expectedMigrations: installed,
                        },
                        (source) =>
                            reconstructRecoveryDataInTransaction({
                                source,
                                target: client,
                                signal,
                                transformRow,
                            }),
                    );
                    signal.throwIfAborted();
                    await client.query("COMMIT");
                } catch (error) {
                    await client.query("ROLLBACK");
                    throw error;
                }
                // Only immutable installed migrations run against the reconstructed trusted schema.
                await migrateDatabase(client);
                signal.throwIfAborted();
                await client.query("BEGIN");
                try {
                    await finalizeRecoveryStateInTransaction(client, signal);
                    await client.query("COMMIT");
                } catch (error) {
                    await client.query("ROLLBACK");
                    throw error;
                }
            },
        );
        options.signal.throwIfAborted();
        await options.restoring();
        const preparedDirectory = prepared.directory;
        await promoteRecovery({
            id: options.id,
            env: options.env,
            targetMetadataPath: target.metadataPath,
            sources: await Promise.all(
                ["storage", "application"].map((root) =>
                    archiveRoot(join(preparedDirectory, root)),
                ),
            ),
            snapshot: options.snapshot,
            signal: options.signal,
            committing: options.committing,
        });
    } catch (error) {
        failure = error;
    }
    const cleanup: unknown[] = [];
    for (const resource of [target, candidate, prepared]) {
        try {
            await resource?.dispose();
        } catch (error) {
            cleanup.push(error);
        }
    }
    if (failure && cleanup.length)
        throw new AggregateError(
            [...(failure ? [failure] : []), ...cleanup],
            "Recovery resources could not be removed",
        );
    if (failure) throw failure;
    // Isolated staging cleanup cannot undo a proven live restore. Keep its journals for the caller/startup retry.
    return { cleanupRequired: cleanup.length > 0 };
};
