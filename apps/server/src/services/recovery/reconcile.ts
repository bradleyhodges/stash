import { join } from "node:path";
import type { Environment } from "../../config.js";
import { readPrivateJson, withBackupLock } from "../backups/private-files.js";
import { PRO_STATE_DIRECTORY, servicePaths } from "../paths.js";
import { resolveRecoveryCommit } from "./commit.js";
import { openRecoveryFiles, type RecoveryFileRoot } from "./files.js";
import {
    liveRecoveryIdentity,
    withLiveRecoveryDatabase,
} from "./live-database.js";

/**
 * Configure the filesystem journal and roots for the current instance.
 *
 * @param env - The instance paths and live database destination.
 *
 * @returns Filesystem roots and the database binding recorded in the journal.
 *
 * @remarks The application root keeps the current installation's Pro identity.
 */
export const recoveryFileConfiguration = (
    env: Environment,
): {
    journalDirectory: string;
    roots: readonly RecoveryFileRoot[];
    binding: string;
} => {
    const paths = servicePaths(env);

    return {
        journalDirectory: join(paths.data, "recovery"),
        binding: liveRecoveryIdentity(env),
        roots: [
            { target: paths.storage, archiveRoot: "storage" },
            {
                target: paths.application,
                archiveRoot: "application",
                preserve: [PRO_STATE_DIRECTORY],
            },
        ],
    };
};

interface RecoveryReconcileOptions {
    env?: Environment;
    signal: AbortSignal;
    committed?: (id: string, signal: AbortSignal) => Promise<boolean>;
}

/**
 * Reconcile the durable filesystem journal before startup permits writers.
 *
 * @param options - Instance configuration, cancellation and optional commit verification.
 *
 * @returns Whether a prior restore was absent, completed or rolled back.
 *
 * @remarks An outage while checking an uncertain commit leaves the journal unresolved.
 */
export const reconcileRecoveryFiles = async (
    options: RecoveryReconcileOptions,
): Promise<"none" | "completed" | "rolled_back"> => {
    options.signal.throwIfAborted();
    const env = options.env ?? process.env;
    const directory = join(servicePaths(env).data, "recovery");

    return withBackupLock(directory, options.signal, async (signal) => {
        // Check even journal absence under the lock because an active restore may not have published it yet
        if ((await readPrivateJson(join(directory, "files.json"))) === null)
            return "none";

        const files = await openRecoveryFiles({
            ...recoveryFileConfiguration(env),
            legacyBinding: liveRecoveryIdentity(env, "sha256"),
        });
        if (!files) return "none";

        // Resolve uncertain installed files against the durable database commit marker
        const committed =
            options.committed ??
            ((id, lifetime) =>
                withLiveRecoveryDatabase(env, lifetime, (client) =>
                    resolveRecoveryCommit(client, id),
                ));
        const complete =
            files.phase === "committed" ||
            (files.phase === "installed" &&
                (await committed(files.id, signal)));
        signal.throwIfAborted();

        // Finish the chosen direction before releasing the lock, including during shutdown
        if (complete) {
            await files.complete();
            return "completed";
        }

        await files.rollback();

        return "rolled_back";
    });
};
