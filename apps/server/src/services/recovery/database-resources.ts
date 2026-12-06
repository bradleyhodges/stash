import { createHash, randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import { isAbsolute } from "node:path";

import { connectionSettings } from "@repo/database/connection-settings";
import pg from "pg";
import { z } from "zod";

import type { Environment } from "../../config.js";
import { readPrivateJson, writePrivateJson } from "../backups/private-files.js";

export const recoveryClusterDigest = z
    .string()
    .regex(/^[a-f0-9]{64}(?:[a-f0-9]{64})?$/);

const clusterAddress = (url: URL): string =>
    `${url.hostname}:${url.port || "5432"}`;

/** Private journal identity shared by source candidates and trusted schema targets. */
export interface DatabaseResourceMetadata {
    token: string;
    cluster: string;
    lockKey: [number, number];
    database: string;
    role: string;
    databaseOid: number | null;
    roleOid: number | null;
    phase: string;
}

/** Errors intentionally omit PostgreSQL diagnostics, credentials, SQL and executable arguments. */
export class RecoveryDatabaseError extends Error {
    constructor(
        readonly code:
            | "invalid_configuration"
            | "invalid_dump"
            | "incompatible_dump"
            | "database_size_limit"
            | "restore_failed"
            | "cancelled"
            | "timeout"
            | "cleanup_failed"
            | "read_failed"
            | "busy"
            | "target_failed",
    ) {
        super(`Recovery database operation failed (${code})`);
        this.name = "RecoveryDatabaseError";
    }
}

/** Refuse URL startup overrides so a restricted connection cannot inherit a different user or database. */
export const configuration = (
    env: Environment,
): { url: URL; cluster: string; ssl: pg.ClientConfig["ssl"] } => {
    if (!env.MIGRATION_DATABASE_URL)
        throw new RecoveryDatabaseError("invalid_configuration");
    const settings = connectionSettings({
        DATABASE_URL: env.MIGRATION_DATABASE_URL,
        DATABASE_SSL: env.DATABASE_SSL,
        DATABASE_SSL_CA: env.DATABASE_SSL_CA,
    });
    const url = new URL(settings.url);
    if (!url.username || url.pathname.length < 2 || url.search || url.hash)
        throw new RecoveryDatabaseError("invalid_configuration");

    return {
        url,
        cluster: createHash("sha512").update(clusterAddress(url)).digest("hex"),
        ssl:
            typeof settings.options.ssl === "object"
                ? settings.options.ssl
                : false,
    };
};

/** Recognize a journal created for this cluster before or after the digest upgrade. */
export const matchesRecoveryCluster = (
    config: ReturnType<typeof configuration>,
    digest: string,
): boolean =>
    digest.length === 64
        ? digest ===
          createHash("sha256").update(clusterAddress(config.url)).digest("hex")
        : digest === config.cluster;

/** Bound every control/validation connection and close it on cancellation, including idle errors. */
export const session = async <T>(
    config: ReturnType<typeof configuration>,
    signal: AbortSignal,
    operation: (client: pg.Client) => Promise<T>,
    queryTimeoutMs = 11_000,
): Promise<T> => {
    signal.throwIfAborted();
    const client = new pg.Client({
        connectionString: config.url.href,
        ssl: config.ssl,
        connectionTimeoutMillis: 10_000,
        query_timeout: queryTimeoutMs,
        statement_timeout: 10_000,
        lock_timeout: 5000,
        application_name: "stash-recovery",
        options: "-c search_path=pg_catalog",
    });
    let ending: Promise<void> | undefined;
    const end = (): Promise<void> => {
        ending ??= client.end();
        return ending;
    };
    const cancel = (): void => {
        void end().catch(() => {});
    };
    client.on("error", cancel);
    signal.addEventListener("abort", cancel, { once: true });
    try {
        // pg does not settle connect() when end() interrupts startup. Observe its public end event
        // only for this handshake; application callbacks are still always awaited to completion.
        await new Promise<void>((resolve, reject) => {
            const ended = (): void =>
                reject(new RecoveryDatabaseError("cancelled"));
            client.once("end", ended);
            void client.connect().then(
                () => {
                    client.removeListener("end", ended);
                    resolve();
                },
                (error: unknown) => {
                    client.removeListener("end", ended);
                    reject(error);
                },
            );
        });
        signal.throwIfAborted();
        return await operation(client);
    } finally {
        signal.removeEventListener("abort", cancel);
        await end();
        client.removeListener("error", cancel);
    }
};

/** Match exact owned resources before cleanup; a crash before recording OIDs uses the random role marker. */
export const resources = async (
    client: pg.Client,
    metadata: DatabaseResourceMetadata,
): Promise<{ roleOid: number | null; databaseOid: number | null }> => {
    const role = (
        await client.query<{ oid: number; marker: string | null }>(
            "SELECT oid, pg_catalog.shobj_description(oid,'pg_authid') AS marker FROM pg_catalog.pg_roles WHERE rolname=$1",
            [metadata.role],
        )
    ).rows[0];
    if (
        role &&
        (role.marker !== metadata.token ||
            (metadata.roleOid !== null && role.oid !== metadata.roleOid))
    )
        throw new RecoveryDatabaseError("cleanup_failed");
    const database = (
        await client.query<{ oid: number; datdba: number }>(
            "SELECT oid,datdba FROM pg_catalog.pg_database WHERE datname=$1",
            [metadata.database],
        )
    ).rows[0];
    if (
        database &&
        (!role ||
            database.datdba !== role.oid ||
            (metadata.databaseOid !== null &&
                database.oid !== metadata.databaseOid))
    )
        throw new RecoveryDatabaseError("cleanup_failed");

    return { roleOid: role?.oid ?? null, databaseOid: database?.oid ?? null };
};

/** Seal a verified candidate and terminate only its dedicated login, including sessions in other databases. */
export const sealCandidate = async (
    client: pg.Client,
    metadata: DatabaseResourceMetadata,
): Promise<void> => {
    const owned = await resources(client, metadata);
    if (owned.databaseOid === null || owned.roleOid === null)
        throw new RecoveryDatabaseError("read_failed");
    await client.query(`ALTER ROLE "${metadata.role}" NOLOGIN PASSWORD NULL`);
    await client.query(
        `ALTER DATABASE "${metadata.database}" ALLOW_CONNECTIONS false`,
    );
    await client.query(
        "SELECT pg_catalog.pg_terminate_backend(pid) FROM pg_catalog.pg_stat_activity WHERE usesysid=$1",
        [owned.roleOid],
    );
};

/** Create only journal-owned resources; durable role markers cover a lost creation acknowledgment. */
export const createDatabaseResources = async (
    config: ReturnType<typeof configuration>,
    metadata: DatabaseResourceMetadata,
    metadataPath: string,
    password: string,
    signal: AbortSignal,
): Promise<void> => {
    await session(config, signal, async (client) => {
        const prepared = await client.query<{
            max_prepared_transactions: string;
        }>("SHOW max_prepared_transactions");
        if (prepared.rows[0]?.max_prepared_transactions !== "0")
            throw new RecoveryDatabaseError("invalid_configuration");
        await client.query("BEGIN");
        await client.query(
            `CREATE ROLE "${metadata.role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2 PASSWORD '${password}'`,
        );
        await client.query(
            `COMMENT ON ROLE "${metadata.role}" IS '${metadata.token}'`,
        );
        await client.query("COMMIT");
        metadata.roleOid = (await resources(client, metadata)).roleOid;
        await writePrivateJson(metadataPath, metadata);
        await client.query(
            `CREATE DATABASE "${metadata.database}" OWNER "${metadata.role}" TEMPLATE template0`,
        );
        metadata.databaseOid = (await resources(client, metadata)).databaseOid;
        await writePrivateJson(metadataPath, metadata);
    });
};

/**
 * Open a verified dedicated login without handing its credential to trusted callers.
 * Each callback must settle cooperatively on the combined signal; sealing never races late writes.
 */
export const withDatabaseResources = async <T>(
    options: {
        config: ReturnType<typeof configuration>;
        metadata: DatabaseResourceMetadata;
        metadataPath: string;
        signal: AbortSignal;
        timeoutMs: number;
        activePhase: string;
        sealedPhase: string;
        failureCode: "read_failed" | "target_failed";
        queryTimeoutMs?: number;
    },
    operation: (client: pg.Client, signal: AbortSignal) => Promise<T>,
): Promise<T> => {
    const { config, metadata, metadataPath, timeoutMs } = options;
    if (options.signal.aborted) throw new RecoveryDatabaseError("cancelled");
    const deadline = AbortSignal.timeout(timeoutMs);
    const controlLifetime = AbortSignal.timeout(timeoutMs + 30_000);
    let requiresSeal = false;
    try {
        return await session(config, controlLifetime, async (control) => {
            const locked = await control.query<{ locked: boolean }>(
                "SELECT pg_catalog.pg_try_advisory_lock($1,$2) AS locked",
                metadata.lockKey,
            );
            if (!locked.rows[0]?.locked)
                throw new RecoveryDatabaseError("busy");
            const lost = new AbortController();
            const controlLost = (): void => lost.abort();
            control.on("error", controlLost);
            const signal = AbortSignal.any([
                options.signal,
                deadline,
                lost.signal,
            ]);
            try {
                // Seal orphaned sessions before issuing a fresh credential after process interruption.
                requiresSeal = true;
                await sealCandidate(control, metadata);
                metadata.phase = options.activePhase;
                await writePrivateJson(metadataPath, metadata);
                signal.throwIfAborted();
                const password = randomBytes(32).toString("hex");
                await control.query(
                    `ALTER ROLE "${metadata.role}" LOGIN PASSWORD '${password}'`,
                );
                await control.query(
                    `ALTER DATABASE "${metadata.database}" ALLOW_CONNECTIONS true`,
                );
                const restrictedURL = new URL(config.url);
                restrictedURL.pathname = `/${metadata.database}`;
                restrictedURL.username = metadata.role;
                restrictedURL.password = password;
                return await session(
                    { ...config, url: restrictedURL },
                    signal,
                    async (client) => {
                        signal.throwIfAborted();
                        const value = await operation(client, signal);
                        signal.throwIfAborted();
                        return value;
                    },
                    options.queryTimeoutMs,
                );
            } finally {
                control.removeListener("error", controlLost);
                if (requiresSeal) {
                    await sealCandidate(control, metadata);
                    metadata.phase = options.sealedPhase;
                    await writePrivateJson(metadataPath, metadata);
                    requiresSeal = false;
                }
            }
        });
    } catch (error) {
        // Reacquire the private lock after losing control; a newer callback must finish before repair.
        if (requiresSeal) {
            try {
                await session(
                    config,
                    AbortSignal.timeout(30_000),
                    async (control) => {
                        await control.query(
                            "SELECT pg_catalog.pg_advisory_lock($1,$2)",
                            metadata.lockKey,
                        );
                        await sealCandidate(control, metadata);
                        metadata.phase = options.sealedPhase;
                        await writePrivateJson(metadataPath, metadata);
                    },
                );
            } catch {
                throw new RecoveryDatabaseError("cleanup_failed");
            }
        }
        if (options.signal.aborted)
            throw new RecoveryDatabaseError("cancelled");
        if (deadline.aborted) throw new RecoveryDatabaseError("timeout");
        throw error instanceof RecoveryDatabaseError &&
            error.code !== "cancelled"
            ? error
            : new RecoveryDatabaseError(options.failureCode);
    }
};

/** Dispose only the exact recorded candidate; failures retain metadata for an explicit retry after restart. */
export const cleanupDatabaseResources = async (options: {
    metadataPath: string;
    env?: Environment;
    parseMetadata(value: unknown): DatabaseResourceMetadata;
}): Promise<void> => {
    try {
        if (!isAbsolute(options.metadataPath))
            throw new RecoveryDatabaseError("cleanup_failed");
        const value = await readPrivateJson(options.metadataPath);
        if (value === null) return;
        const metadata = options.parseMetadata(value);
        const config = configuration(options.env ?? process.env);
        if (
            !matchesRecoveryCluster(config, metadata.cluster) ||
            decodeURIComponent(config.url.pathname.slice(1)) ===
                metadata.database
        )
            throw new RecoveryDatabaseError("cleanup_failed");

        // Cleanup deliberately ignores the aborted restore signal, but has its own finite budget.
        await session(config, AbortSignal.timeout(30_000), async (client) => {
            // Session locks work outside transactions, which CREATE/DROP DATABASE require.
            await client.query(
                "SELECT pg_catalog.pg_advisory_lock($1,$2)",
                metadata.lockKey,
            );
            const owned = await resources(client, metadata);
            if (owned.roleOid !== null)
                await client.query(
                    `ALTER ROLE "${metadata.role}" NOLOGIN PASSWORD NULL`,
                );
            if (owned.roleOid !== null)
                await client.query(
                    "SELECT pg_catalog.pg_terminate_backend(pid) FROM pg_catalog.pg_stat_activity WHERE usesysid=$1",
                    [owned.roleOid],
                );
            if (owned.databaseOid !== null) {
                await client.query(
                    `ALTER DATABASE "${metadata.database}" ALLOW_CONNECTIONS false`,
                );
                await client.query(
                    `DROP DATABASE "${metadata.database}" WITH (FORCE)`,
                );
            }
            if (owned.roleOid !== null)
                await client.query(`DROP ROLE "${metadata.role}"`);
        });
        await rm(options.metadataPath, { force: true });
    } catch {
        throw new RecoveryDatabaseError("cleanup_failed");
    }
};
