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

/** Keep the currently activated Pro identity while restoring other application files. */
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

/**
 * Reconcile durable filesystem evidence before migrations, readiness or application writers.
 * A database outage during an uncertain commit fails closed; it must never be
 * interpreted as proof that the database rolled back. The recovery-directory lock
 * prevents startup from racing another process that is still restoring files.
 */
export const reconcileRecoveryFiles = async (options: {
    env?: Environment;
    signal: AbortSignal;
    committed?: (id: string, signal: AbortSignal) => Promise<boolean>;
}): Promise<"none" | "completed" | "rolled_back"> => {
    options.signal.throwIfAborted();
    const env = options.env ?? process.env;
    const directory = join(servicePaths(env).data, "recovery");
    return withBackupLock(directory, options.signal, async (signal) => {
        // An active owner may not have published files.json yet, so even absence is checked under its lock.
        // Ordinary startup still needs no recovery database configuration when the journal is absent.
        if ((await readPrivateJson(join(directory, "files.json"))) === null)
            return "none";
        const files = await openRecoveryFiles({
            ...recoveryFileConfiguration(env),
            legacyBinding: liveRecoveryIdentity(env, "sha256"),
        });
        if (!files) return "none";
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
        // The chosen direction must settle before releasing the lock, even during shutdown.
        if (complete) {
            await files.complete();
            return "completed";
        }
        await files.rollback();
        return "rolled_back";
    });
};
