import { join } from "node:path";

import type { Environment } from "../../config.js";
import { readPrivateJson } from "../backups/private-files.js";
import { servicePaths } from "../paths.js";
import { hasRecoveryCommit } from "./commit.js";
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
            { target: paths.storage },
            { target: paths.application, preserve: ["pro"] },
        ],
    };
};

/**
 * Reconcile durable filesystem evidence before migrations, readiness or application writers.
 * A database outage during an uncertain commit fails closed; it must never be
 * interpreted as proof that the database rolled back.
 */
export const reconcileRecoveryFiles = async (options: {
    env?: Environment;
    signal: AbortSignal;
    committed?: (id: string, signal: AbortSignal) => Promise<boolean>;
}): Promise<"none" | "completed" | "rolled_back"> => {
    options.signal.throwIfAborted();
    const env = options.env ?? process.env;
    // Ordinary startup does not need recovery-specific connection settings when no restore is pending.
    if (
        (await readPrivateJson(
            join(servicePaths(env).data, "recovery", "files.json"),
        )) === null
    )
        return "none";
    const files = await openRecoveryFiles(recoveryFileConfiguration(env));
    if (!files) return "none";
    const committed =
        options.committed ??
        ((id, signal) =>
            withLiveRecoveryDatabase(env, signal, (client) =>
                hasRecoveryCommit(client, id),
            ));
    const complete =
        files.phase === "committed" ||
        (files.phase === "installed" &&
            (await committed(files.id, options.signal)));
    options.signal.throwIfAborted();
    // The chosen direction must settle even if shutdown interrupts its caller.
    if (complete) {
        await files.complete();
        return "completed";
    }
    await files.rollback();
    return "rolled_back";
};
