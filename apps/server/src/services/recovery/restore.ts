import { join } from "node:path";
import {
    migrateDatabase,
    migrationManifest,
} from "@repo/database/scripts/migrations.mjs";
import type { Environment } from "../../config.js";
import type { BackupIntegrity } from "../backups/contracts.js";
import { validateDatabaseDump } from "../backups/database.js";
import type { BackupServiceOptions } from "../backups/service.js";
import type { CapturedRecoveryArchive } from "./capture.js";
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

interface RestoreOptions {
    id: string;
    source: string | CapturedRecoveryArchive;
    directory: string;
    encryptionKey: string;
    expected?: BackupIntegrity;
    env: Environment;
    signal: AbortSignal;
    snapshot: BackupServiceOptions["snapshot"];
    restoring(): Promise<void>;
    committing(): Promise<void>;
}

/**
 * Authenticate an archive and promote data reconstructed in the installed schema.
 *
 * @param options - The archive, owned workspace, destination and phase callbacks.
 *
 * @returns Whether cleanup still needs the operation's private journals.
 *
 * @remarks The caller serializes restoration. Archived executable objects never
 * run with live owner authority or become part of the live database.
 */
export const restoreArchive = async (
    options: RestoreOptions,
): Promise<{ cleanupRequired: boolean }> => {
    let prepared: Awaited<ReturnType<typeof prepareRecovery>> | undefined;
    let candidate: RecoveryDatabaseCandidate | undefined;
    let target: RecoveryTarget | undefined;
    let failure: unknown;
    try {
        // Validate the archive and its native dump before creating isolated databases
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

        // Authenticate source credentials and derive the transform for the destination key
        const transformRow = recoveryCredentialTransform(
            prepared.instanceSecrets.encryptionKey,
            options.env.STASH_ENCRYPTION_KEY ?? "",
        );

        // Use the installed migration manifest for both the quarantined source and trusted target
        const installed = await migrationManifest();
        const resources = join(options.directory, "resources");
        candidate = await restoreRecoveryDatabase({
            input: prepared.databaseDump,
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
                // Reconstruct only table data before applying newer trusted migrations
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

                // Apply only immutable installed migrations to the reconstructed data
                await migrateDatabase(client);
                signal.throwIfAborted();
                await client.query("BEGIN");
                try {
                    // Expire restored execution and session authority before promotion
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
        await promoteRecovery({
            id: options.id,
            env: options.env,
            targetMetadataPath: target.metadataPath,
            sources: prepared.replayFiles,
            snapshot: options.snapshot,
            signal: options.signal,
            committing: options.committing,
        });
    } catch (error) {
        failure = error;
    }

    // Dispose in reverse dependency order and preserve both operation and cleanup failures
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

    // Preserve cleanup journals without changing an already proven live commit
    return { cleanupRequired: cleanup.length > 0 };
};
