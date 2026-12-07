import { createHash } from "node:crypto";
import { connectionSettings } from "@repo/database/connection-settings";
import type pg from "pg";
import type { Environment } from "../../config.js";
import { configuration, session } from "./database-resources.js";

/**
 * Bind a private recovery journal to the configured database destination.
 *
 * @param env - The instance's database settings.
 * @param algorithm - Selects the current digest or the legacy journal digest.
 *
 * @returns A digest of the host, port and database name without credentials.
 */
export const liveRecoveryIdentity = (
    env: Environment,
    algorithm: "sha256" | "sha512" = "sha512",
): string => {
    const url = new URL(connectionSettings(env).url);
    if (!url.hostname || url.pathname.length < 2 || url.search || url.hash)
        throw new Error("Recovery requires an explicit database destination");

    return createHash(algorithm)
        .update(
            `${url.hostname}:${url.port || "5432"}/${decodeURIComponent(url.pathname.slice(1))}`,
        )
        .digest("hex");
};

/**
 * Open a dedicated owner session only to the configured live database.
 *
 * @param env - The owner and live runtime database settings.
 * @param signal - The finite lifetime shared by owner queries and callback filesystem work.
 * @param operation - The live database work, including any writes it starts.
 *
 * @returns The callback result while the owner session is still valid.
 *
 * @remarks Disconnect rolls back unfinished transactions. Archive databases use a separate owner session.
 */
export const withLiveRecoveryDatabase = async <T>(
    env: Environment,
    signal: AbortSignal,
    operation: (client: pg.Client) => Promise<T>,
): Promise<T> => {
    signal.throwIfAborted();

    // Require the owner credentials to point to the same database as the runtime
    const config = configuration(env);
    const ownerIdentity = liveRecoveryIdentity({
        ...env,
        DATABASE_URL: config.url.href,
        STASH_DATABASE_URL_FILE: undefined,
    });
    if (ownerIdentity !== liveRecoveryIdentity(env))
        throw new Error(
            "Recovery database connections do not identify the same database",
        );

    return session(
        config,
        signal,
        async (client) => {
            // Bound SQL and lock waits while leaving interleaved filesystem work to the operation signal
            await client.query(
                "SET statement_timeout='60s'; SET lock_timeout='10s'; SET idle_in_transaction_session_timeout=0; SET application_name='stash-recovery-live'",
            );
            const result = await operation(client);
            signal.throwIfAborted();

            return result;
        },
        61_000,
    );
};
