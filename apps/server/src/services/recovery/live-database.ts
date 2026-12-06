import { createHash } from "node:crypto";

import { connectionSettings } from "@repo/database/connection-settings";
import type pg from "pg";

import type { Environment } from "../../config.js";
import { configuration, session } from "./database-resources.js";

/** Bind a private recovery journal to the configured database without retaining credentials. */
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
 * Callers supply a finite lifetime and await every callback write; disconnect
 * rolls back unfinished transactions. Never use this to query an archive database.
 */
export const withLiveRecoveryDatabase = async <T>(
    env: Environment,
    signal: AbortSignal,
    operation: (client: pg.Client) => Promise<T>,
): Promise<T> => {
    signal.throwIfAborted();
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
            // A finite operation signal bounds filesystem work between statements in this dedicated transaction.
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
