import { createHash, randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { connectionSettings } from "@repo/database/connection-settings";
import pg from "pg";
import { z } from "zod";
import type { Environment } from "../../config.js";
import { readPrivateJson, writePrivateJson } from "../backups/private-files.js";

const DEFAULT_QUERY_TIMEOUT_MS = 11_000;
const CONNECTION_TIMEOUT_MS = 10_000;
const STATEMENT_TIMEOUT_MS = 10_000;
const LOCK_TIMEOUT_MS = 5_000;
const CLEANUP_TIMEOUT_MS = 30_000;
const RESOURCE_PASSWORD_BYTES = 32;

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

/**
 * Load the owner database configuration used to manage isolated resources.
 *
 * @param env - The instance's migration URL and TLS settings.
 *
 * @returns The endpoint, credential-independent cluster digest and TLS options.
 *
 * @throws {RecoveryDatabaseError} If the configured URL can override the intended connection.
 */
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

/**
 * Verify a journal's cluster identifier across the digest upgrade.
 *
 * @param config - The current owner connection and cluster identifier.
 * @param digest - The stored SHA-256 or SHA-512 digest.
 *
 * @returns Whether the journal belongs to this cluster.
 */
export const matchesRecoveryCluster = (
    config: ReturnType<typeof configuration>,
    digest: string,
): boolean =>
    digest.length === 64
        ? digest ===
          createHash("sha256").update(clusterAddress(config.url)).digest("hex")
        : digest === config.cluster;

/**
 * Run and settle a callback on a dedicated, bounded database connection.
 *
 * @param config - The owner or restricted connection configuration.
 * @param signal - Cancels connection startup and closes the live session.
 * @param operation - The callback that owns any application queries and transactions.
 * @param queryTimeoutMs - The driver deadline for each query.
 *
 * @returns The settled callback result.
 */
export const session = async <T>(
    config: ReturnType<typeof configuration>,
    signal: AbortSignal,
    operation: (client: pg.Client) => Promise<T>,
    queryTimeoutMs: number = DEFAULT_QUERY_TIMEOUT_MS,
): Promise<T> => {
    signal.throwIfAborted();
    const client = new pg.Client({
        connectionString: config.url.href,
        ssl: config.ssl,
        connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
        query_timeout: queryTimeoutMs,
        statement_timeout: STATEMENT_TIMEOUT_MS,
        lock_timeout: LOCK_TIMEOUT_MS,
        application_name: "stash-recovery",
        options: "-c search_path=pg_catalog",
    });

    let ending: Promise<void> | undefined;

    /** Share close so cancellation, idle errors and finalization end the session once. */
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
        // Observe end during startup because pg connect can remain pending when close interrupts it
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

        // Await callback settlement so later cleanup cannot race its outstanding writes
        return await operation(client);
    } finally {
        signal.removeEventListener("abort", cancel);
        await end();
        client.removeListener("error", cancel);
    }
};

/**
 * Confirm ownership of any database and role named in the resource journal.
 *
 * @param client - The dedicated owner session.
 * @param metadata - The validated role marker and any recorded OIDs.
 *
 * @returns The exact owned OIDs, with null for resources that do not exist.
 *
 * @throws {RecoveryDatabaseError} If a named resource has a different identity.
 */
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

    // Before OIDs are durable, the marked role still proves the database's owner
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

/**
 * Seal a verified candidate and terminate sessions only for its dedicated role.
 *
 * @param client - The dedicated owner session.
 * @param metadata - The parsed journal that identifies the candidate and its role.
 */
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

/**
 * Create the restricted database and role after the resource journal is durable.
 *
 * @param config - The owner connection configuration.
 * @param metadata - The allocated journal identity, updated as OIDs become known.
 * @param metadataPath - The private journal to update after each creation step.
 * @param password - The temporary credential for the restricted role.
 * @param signal - The creation lifetime.
 */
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

        // Commit the role and its ownership marker together
        await client.query("BEGIN");
        await client.query(
            `CREATE ROLE "${metadata.role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2 PASSWORD '${password}'`,
        );
        await client.query(
            `COMMENT ON ROLE "${metadata.role}" IS '${metadata.token}'`,
        );
        await client.query("COMMIT");

        // Persist the role before creating the database under that owner
        metadata.roleOid = (await resources(client, metadata)).roleOid;
        await writePrivateJson(metadataPath, metadata);
        await client.query(
            `CREATE DATABASE "${metadata.database}" OWNER "${metadata.role}" TEMPLATE template0`,
        );
        metadata.databaseOid = (await resources(client, metadata)).databaseOid;
        await writePrivateJson(metadataPath, metadata);
    });
};

interface ResourceAccessOptions {
    config: ReturnType<typeof configuration>;
    metadata: DatabaseResourceMetadata;
    metadataPath: string;
    signal: AbortSignal;
    timeoutMs: number;
    activePhase: string;
    sealedPhase: string;
    failureCode: "read_failed" | "target_failed";
    queryTimeoutMs?: number;
}

/**
 * Open a verified dedicated login without handing its credential to trusted callers.
 *
 * @param options - The private journal, verified connection and active and sealed phases.
 * @param operation - The callback that cooperatively settles on the combined signal.
 *
 * @returns The callback result after the temporary login has been resealed.
 */
export const withDatabaseResources = async <T>(
    options: ResourceAccessOptions,
    operation: (client: pg.Client, signal: AbortSignal) => Promise<T>,
): Promise<T> => {
    const { config, metadata, metadataPath, timeoutMs } = options;
    if (options.signal.aborted) throw new RecoveryDatabaseError("cancelled");

    const deadline = AbortSignal.timeout(timeoutMs);
    const controlLifetime = AbortSignal.timeout(timeoutMs + CLEANUP_TIMEOUT_MS);
    let requiresSeal = false;
    try {
        return await session(config, controlLifetime, async (control) => {
            const locked = await control.query<{ locked: boolean }>(
                "SELECT pg_catalog.pg_try_advisory_lock($1,$2) AS locked",
                metadata.lockKey,
            );
            if (!locked.rows[0]?.locked)
                throw new RecoveryDatabaseError("busy");

            // Cancel the callback if the owner session that holds the lock is lost
            const lost = new AbortController();
            const controlLost = (): void => lost.abort();
            control.on("error", controlLost);
            const signal = AbortSignal.any([
                options.signal,
                deadline,
                lost.signal,
            ]);
            try {
                // Close orphaned sessions before issuing a fresh credential
                requiresSeal = true;
                await sealCandidate(control, metadata);
                metadata.phase = options.activePhase;
                await writePrivateJson(metadataPath, metadata);
                signal.throwIfAborted();

                const password = randomBytes(RESOURCE_PASSWORD_BYTES).toString(
                    "hex",
                );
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
        // Reacquire the private lock before repair so a newer callback can finish first
        if (requiresSeal) {
            try {
                await session(
                    config,
                    AbortSignal.timeout(CLEANUP_TIMEOUT_MS),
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

/**
 * Dispose only the owned resources named in the journal.
 *
 * @param options - The absolute journal path, owner settings and metadata parser.
 *
 * @throws {RecoveryDatabaseError} If ownership or complete disposal cannot be verified.
 *
 * @remarks Retain metadata on failure so startup can retry.
 */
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

        // Use a separate cleanup deadline even when the restore signal is cancelled
        await session(
            config,
            AbortSignal.timeout(CLEANUP_TIMEOUT_MS),
            async (client) => {
                // Hold a session lock across database commands that cannot run in a transaction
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
            },
        );

        await rm(options.metadataPath, { force: true });
    } catch {
        throw new RecoveryDatabaseError("cleanup_failed");
    }
};
