import type { Environment } from "../../config.js";
import { MaintenanceError } from "../../maintenance.js";
import type { BackupServiceOptions } from "../backups/service.js";
import { recordRecoveryCommit, resolveRecoveryCommit } from "./commit.js";
import {
    openRecoveryFiles,
    prepareRecoveryFiles,
    type RecoveryFileSources,
    type RecoveryFileTransaction,
} from "./files.js";
import { withLiveRecoveryDatabase } from "./live-database.js";
import { recoveryFileConfiguration } from "./reconcile.js";
import { reconstructRecoveryDataInTransaction } from "./reconstruct.js";
import { assertRecoveryFirstRunInTransaction } from "./state.js";
import { readRecoveryTarget } from "./target.js";

const COMMIT_RESOLUTION_TIMEOUT_MS = 30_000;

interface PromoteOptions {
    id: string;
    env: Environment;
    targetMetadataPath: string;
    sources: RecoveryFileSources;
    signal: AbortSignal;
    snapshot: BackupServiceOptions["snapshot"];
    committing(): Promise<void>;
}

/**
 * Promote validated data and staged files while application writers are paused.
 *
 * @param options - The validated target, replayable files and maintenance callbacks.
 *
 * @throws {MaintenanceError} If the database outcome or filesystem journal needs reconciliation.
 *
 * @remarks The live rows and commit marker share a transaction. Files retain rollback
 * evidence until a live owner session proves the commit decision.
 */
export const promoteRecovery = async (
    options: PromoteOptions,
): Promise<void> => {
    let committed = false;
    let failure: unknown;
    try {
        await options.snapshot(
            async (signal) => {
                let files: RecoveryFileTransaction | undefined;
                let attempted = false;
                try {
                    // Stage files in the journal workspace before opening the live transaction
                    files = await prepareRecoveryFiles({
                        ...recoveryFileConfiguration(options.env),
                        id: options.id,
                        sources: options.sources,
                        signal,
                    });

                    await readRecoveryTarget(
                        {
                            metadataPath: options.targetMetadataPath,
                            env: options.env,
                            signal,
                        },
                        async (source) => {
                            const combined = AbortSignal.any([
                                signal,
                                source.signal,
                            ]);
                            await withLiveRecoveryDatabase(
                                options.env,
                                combined,
                                async (client) => {
                                    // Fence first-run writers before copying any data to the live database
                                    await client.query("BEGIN");
                                    await assertRecoveryFirstRunInTransaction(
                                        client,
                                        combined,
                                    );
                                    await reconstructRecoveryDataInTransaction({
                                        source,
                                        target: client,
                                        signal: combined,
                                    });
                                    await recordRecoveryCommit(
                                        client,
                                        options.id,
                                    );

                                    // Install files with rollback evidence before crossing the commit boundary
                                    await files?.install(combined);
                                    combined.throwIfAborted();
                                    await options.committing();
                                    combined.throwIfAborted();
                                    attempted = true;
                                    await client.query("COMMIT");
                                    committed = true;
                                },
                            );
                        },
                    );
                } catch (error) {
                    failure = error;

                    if (attempted && !committed) {
                        try {
                            // Resolve a sent COMMIT on a fresh signal even if the caller cancelled
                            committed = await withLiveRecoveryDatabase(
                                options.env,
                                AbortSignal.timeout(
                                    COMMIT_RESOLUTION_TIMEOUT_MS,
                                ),
                                (client) =>
                                    resolveRecoveryCommit(client, options.id),
                            );
                        } catch {
                            throw new MaintenanceError("recovery_required");
                        }
                    }
                }

                // Apply the proven decision while maintenance still owns the file journal
                try {
                    files ??=
                        (await openRecoveryFiles(
                            recoveryFileConfiguration(options.env),
                        )) ?? undefined;
                    if (files && files.id !== options.id)
                        throw new Error(
                            "Another recovery journal needs reconciliation",
                        );
                    if (committed) await files?.complete();
                    else await files?.rollback();
                } catch {
                    throw new MaintenanceError("recovery_required");
                }

                if (!committed)
                    throw failure ?? new Error("Recovery promotion failed");
            },
            options.signal,
            {},
        );
    } catch (error) {
        if (
            error instanceof MaintenanceError &&
            ["recovery_required", "resume_failed"].includes(error.code)
        )
            throw new MaintenanceError("recovery_required");

        // A proven commit remains a success even after caller cancellation
        if (committed) return;

        throw failure ?? error;
    }
};
