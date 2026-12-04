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

/**
 * Promote validated data while every application writer is paused. The database
 * marker and restored rows share one transaction; files retain rollback evidence
 * until a fresh owner connection proves which side of COMMIT survived.
 */
export const promoteRecovery = async (options: {
    id: string;
    env: Environment;
    targetMetadataPath: string;
    sources: RecoveryFileSources;
    signal: AbortSignal;
    snapshot: BackupServiceOptions["snapshot"];
    committing(): Promise<void>;
}): Promise<void> => {
    let committed = false;
    let failure: unknown;
    try {
        await options.snapshot(
            async (signal) => {
                let files: RecoveryFileTransaction | undefined;
                let attempted = false;
                try {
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
                            // Cancellation is no longer evidence of rollback once COMMIT was sent.
                            committed = await withLiveRecoveryDatabase(
                                options.env,
                                AbortSignal.timeout(30_000),
                                (client) =>
                                    resolveRecoveryCommit(client, options.id),
                            );
                        } catch {
                            throw new MaintenanceError("recovery_required");
                        }
                    }
                }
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
        // An abort after a proven commit cannot turn a successful restoration into cancellation.
        if (committed) return;
        throw failure ?? error;
    }
};
