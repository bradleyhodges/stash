import { createHash, randomBytes } from "node:crypto";
import { lstat, rm } from "node:fs/promises";
import { isAbsolute, join, parse, resolve } from "node:path";

import { connectionSettings } from "@repo/database/connection-settings";
import pg from "pg";
import { z } from "zod";

import type { Environment } from "../../config.js";
import { withDatabaseEnvironment } from "../backups/database.js";
import {
    privateDirectory,
    readPrivateJson,
    writePrivateJson,
} from "../backups/private-files.js";
import { runBackupProcess } from "../backups/process.js";

const metadataSchema = z.strictObject({
    version: z.literal(1),
    token: z.string().regex(/^[a-f0-9]{64}$/),
    cluster: z.string().regex(/^[a-f0-9]{64}$/),
    lockKey: z.tuple([
        z.number().int().min(-2147483648).max(2147483647),
        z.number().int().min(-2147483648).max(2147483647),
    ]),
    database: z.string().regex(/^stash_restore_[a-f0-9]{32}$/),
    role: z.string().regex(/^stash_restore_role_[a-f0-9]{32}$/),
    databaseOid: z.number().int().positive().nullable(),
    roleOid: z.number().int().positive().nullable(),
    phase: z.enum(["creating", "restoring", "untrusted", "reading"]),
});
type Metadata = z.infer<typeof metadataSchema>;

export interface RecoveryMigration {
    name: string;
    sha256: string;
}

interface Options {
    input: string;
    workingDirectory: string;
    env?: Environment;
    signal: AbortSignal;
    /** Trusted installed migration order, never obtained from the candidate itself. */
    expectedMigrations: readonly RecoveryMigration[];
    timeoutMs?: number;
}

export interface RecoveryDatabaseCandidate {
    /** Successful restore is not proof that archived functions, triggers or types are safe. */
    trust: "untrusted";
    database: string;
    role: string;
    databaseOid: number;
    roleOid: number;
    metadataPath: string;
    migrations: readonly RecoveryMigration[];
    dispose(): Promise<void>;
}

/** Errors intentionally omit PostgreSQL diagnostics, credentials, SQL and executable arguments. */
export class RecoveryDatabaseError extends Error {
    constructor(
        readonly code:
            | "invalid_configuration"
            | "invalid_dump"
            | "incompatible_dump"
            | "restore_failed"
            | "cancelled"
            | "timeout"
            | "cleanup_failed"
            | "read_failed"
            | "busy",
    ) {
        super(`Recovery database operation failed (${code})`);
        this.name = "RecoveryDatabaseError";
    }
}

/** Refuse URL startup overrides so a restricted connection cannot inherit a different user or database. */
const configuration = (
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
        cluster: createHash("sha256")
            .update(`${url.hostname}:${url.port || "5432"}`)
            .digest("hex"),
        ssl:
            typeof settings.options.ssl === "object"
                ? settings.options.ssl
                : false,
    };
};

/** Queries remain on the restricted source session; credentials and connection control never leave this module. */
export interface RecoveryDatabaseReader {
    readonly migrations: readonly RecoveryMigration[];
    readonly signal: AbortSignal;
    query<Row extends pg.QueryResultRow = pg.QueryResultRow>(
        text: string,
        values?: readonly unknown[],
    ): Promise<pg.QueryResult<Row>>;
}

/** Seal a verified candidate and terminate only its dedicated login, including sessions in other databases. */
const sealCandidate = async (
    client: pg.Client,
    metadata: Metadata,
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
 * Read a sealed UNTRUSTED candidate through a fresh restricted login and a stable read-only snapshot.
 *
 * Only trusted internal extraction code may supply the callback. It must use fixed, validated
 * queries; the source's executable objects remain untrusted. Never pass the reader to HTTP code.
 * A crashed prior read is resealed before reopening, and every outcome reseals with fresh control
 * authority rather than running archive SQL as the migration owner.
 * The callback must use reader.signal for all other I/O and settle cooperatively. Its
 * settlement is always awaited so caller rollback cannot race late target writes.
 */
export const readRecoveryDatabase = async <T>(
    options: {
        metadataPath: string;
        env?: Environment;
        signal: AbortSignal;
        expectedMigrations: readonly RecoveryMigration[];
        timeoutMs?: number;
    },
    operation: (source: RecoveryDatabaseReader) => Promise<T>,
): Promise<T> => {
    const env = options.env ?? process.env;
    const timeoutMs = options.timeoutMs ?? 15 * 60_000;
    let config: ReturnType<typeof configuration>;
    let metadata: Metadata;
    try {
        config = configuration(env);
        if (!isAbsolute(options.metadataPath))
            throw new RecoveryDatabaseError("invalid_configuration");
        metadata = metadataSchema.parse(
            await readPrivateJson(options.metadataPath),
        );
        if (
            !isAbsolute(options.metadataPath) ||
            !["untrusted", "reading"].includes(metadata.phase) ||
            metadata.databaseOid === null ||
            metadata.roleOid === null ||
            config.cluster !== metadata.cluster ||
            decodeURIComponent(config.url.pathname.slice(1)) ===
                metadata.database ||
            !Number.isSafeInteger(timeoutMs) ||
            timeoutMs < 1 ||
            timeoutMs > 3_600_000 ||
            !options.expectedMigrations.length ||
            options.expectedMigrations.length > 1000 ||
            options.expectedMigrations.some(
                (migration, index) =>
                    !migration.name.startsWith(
                        `${String(index + 1).padStart(4, "0")}-`,
                    ) || !/^[a-f0-9]{64}$/.test(migration.sha256),
            )
        )
            throw new RecoveryDatabaseError("invalid_configuration");
    } catch {
        throw new RecoveryDatabaseError("invalid_configuration");
    }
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
                // This also closes orphaned readers after process interruption, before publishing a new credential.
                requiresSeal = true;
                await sealCandidate(control, metadata);
                metadata.phase = "reading";
                await writePrivateJson(options.metadataPath, metadata);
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
                        await client.query(
                            "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
                        );
                        let reading = true;
                        try {
                            const migrations = await validateCandidate(
                                client,
                                options.expectedMigrations,
                            );
                            const reader: RecoveryDatabaseReader = {
                                migrations,
                                signal,
                                async query<Row extends pg.QueryResultRow>(
                                    text: string,
                                    values?: readonly unknown[],
                                ): Promise<pg.QueryResult<Row>> {
                                    if (!reading)
                                        throw new RecoveryDatabaseError(
                                            "read_failed",
                                        );
                                    if (signal.aborted)
                                        throw new RecoveryDatabaseError(
                                            "cancelled",
                                        );
                                    const result = await client.query<Row>(
                                        text,
                                        values ? [...values] : undefined,
                                    );
                                    if (!reading || signal.aborted)
                                        throw new RecoveryDatabaseError(
                                            "cancelled",
                                        );
                                    return result;
                                },
                            };
                            if (signal.aborted)
                                throw new RecoveryDatabaseError("cancelled");
                            // Await target-side cancellation too; a Promise.race would allow late writes after rollback.
                            const value = await operation(reader);
                            if (signal.aborted)
                                throw new RecoveryDatabaseError("cancelled");
                            return value;
                        } finally {
                            reading = false;
                            // Disconnect rolls back even if cancellation already ended the connection.
                            if (!signal.aborted) await client.query("ROLLBACK");
                        }
                    },
                );
            } finally {
                control.removeListener("error", controlLost);
                if (requiresSeal) {
                    await sealCandidate(control, metadata);
                    metadata.phase = "untrusted";
                    await writePrivateJson(options.metadataPath, metadata);
                    requiresSeal = false;
                }
            }
        });
    } catch (error) {
        // A lost control connection releases its lock. Reacquire it before any repair so a newer reader is safe.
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
                        metadata.phase = "untrusted";
                        await writePrivateJson(options.metadataPath, metadata);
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
            : new RecoveryDatabaseError("read_failed");
    }
};

/** Bound every control/validation connection and close it on cancellation, including idle errors. */
const session = async <T>(
    config: ReturnType<typeof configuration>,
    signal: AbortSignal,
    operation: (client: pg.Client) => Promise<T>,
): Promise<T> => {
    signal.throwIfAborted();
    const client = new pg.Client({
        connectionString: config.url.href,
        ssl: config.ssl,
        connectionTimeoutMillis: 10_000,
        query_timeout: 11_000,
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
        await client.connect();
        signal.throwIfAborted();
        return await operation(client);
    } finally {
        signal.removeEventListener("abort", cancel);
        await end();
        client.removeListener("error", cancel);
    }
};

/** Match exact owned resources before cleanup; a crash before recording OIDs uses the random role marker. */
const resources = async (
    client: pg.Client,
    metadata: Metadata,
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

/** Dispose only the exact recorded candidate; failures retain metadata for an explicit retry after restart. */
export const cleanupRecoveryDatabase = async (options: {
    metadataPath: string;
    env?: Environment;
}): Promise<void> => {
    try {
        if (!isAbsolute(options.metadataPath))
            throw new RecoveryDatabaseError("cleanup_failed");
        const value = await readPrivateJson(options.metadataPath);
        if (value === null) return;
        const metadata = metadataSchema.parse(value);
        const config = configuration(options.env ?? process.env);
        if (
            config.cluster !== metadata.cluster ||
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

/** Check compatibility as the restore login, without executing migrations or trusting archived executable objects. */
const validateCandidate = async (
    client: pg.Client,
    expected: readonly RecoveryMigration[],
): Promise<readonly RecoveryMigration[]> => {
    const tables = await client.query<{ relname: string }>(
        "SELECT c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='stash' AND c.relkind='r' AND c.relname = ANY($1::text[])",
        [["user", "user_role", "account", "schema_migration"]],
    );
    const columns = await client.query<{ attname: string }>(
        "SELECT a.attname FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='stash' AND c.relname='schema_migration' AND a.atttypid=25 AND a.attname IN ('name','sha256') AND NOT a.attisdropped",
    );
    if (tables.rowCount !== 4 || columns.rowCount !== 2)
        throw new RecoveryDatabaseError("incompatible_dump");

    const rows = (
        await client.query<RecoveryMigration>(
            'SELECT name,sha256 FROM stash.schema_migration ORDER BY name COLLATE "C" LIMIT $1',
            [expected.length + 1],
        )
    ).rows;
    if (
        !rows.length ||
        rows.length > expected.length ||
        rows.some(
            (row, index) =>
                row.name !== expected[index].name ||
                row.sha256 !== expected[index].sha256,
        )
    )
        throw new RecoveryDatabaseError("incompatible_dump");
    return rows;
};

/**
 * Restore untrusted archive SQL directly as a fresh restricted login in a disposable database.
 *
 * The sealed result remains UNTRUSTED: matching migrations do not authorize promotion or
 * execution as the migration owner. No ownership transfer, live rename or migration occurs.
 */
export const restoreRecoveryDatabase = async (
    options: Options,
): Promise<RecoveryDatabaseCandidate> => {
    const env = options.env ?? process.env;
    let config: ReturnType<typeof configuration>;
    const timeoutMs = options.timeoutMs ?? 15 * 60_000;
    const workingDirectory = resolve(options.workingDirectory);
    try {
        config = configuration(env);
        if (
            !isAbsolute(options.input) ||
            !isAbsolute(options.workingDirectory) ||
            workingDirectory === parse(workingDirectory).root ||
            !Number.isSafeInteger(timeoutMs) ||
            timeoutMs < 1 ||
            timeoutMs > 3_600_000 ||
            !options.expectedMigrations.length ||
            options.expectedMigrations.length > 1000 ||
            options.expectedMigrations.some(
                (migration, index) =>
                    !migration.name.startsWith(
                        `${String(index + 1).padStart(4, "0")}-`,
                    ) || !/^[a-f0-9]{64}$/.test(migration.sha256),
            )
        )
            throw new RecoveryDatabaseError("invalid_configuration");
    } catch {
        throw new RecoveryDatabaseError("invalid_configuration");
    }
    if (options.signal.aborted) throw new RecoveryDatabaseError("cancelled");
    try {
        const input = await lstat(options.input);
        if (
            !input.isFile() ||
            input.isSymbolicLink() ||
            input.size < 5 ||
            input.size > 64 * 1024 ** 3
        )
            throw new RecoveryDatabaseError("invalid_dump");
    } catch {
        throw new RecoveryDatabaseError("invalid_dump");
    }
    const suffix = randomBytes(16).toString("hex");
    const lockKey = randomBytes(8);
    const metadata: Metadata = {
        version: 1,
        token: randomBytes(32).toString("hex"),
        cluster: config.cluster,
        // Unlike the role comment marker, the cleanup lock remains private to the journal.
        lockKey: [lockKey.readInt32BE(0), lockKey.readInt32BE(4)],
        database: `stash_restore_${suffix}`,
        role: `stash_restore_role_${suffix}`,
        databaseOid: null,
        roleOid: null,
        phase: "creating",
    };
    const metadataPath = join(workingDirectory, `database-${suffix}.json`);
    try {
        await privateDirectory(workingDirectory);
        await writePrivateJson(metadataPath, metadata);
    } catch {
        throw new RecoveryDatabaseError("restore_failed");
    }
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any([options.signal, deadline]);
    const password = randomBytes(32).toString("hex");
    try {
        await session(config, signal, async (client) => {
            // Prepared transactions survive disconnected clients and can prevent DROP DATABASE FORCE.
            const prepared = await client.query<{
                max_prepared_transactions: string;
            }>("SHOW max_prepared_transactions");
            if (prepared.rows[0]?.max_prepared_transactions !== "0")
                throw new RecoveryDatabaseError("invalid_configuration");

            // Role creation and its recovery marker commit together, even if acknowledgment is lost.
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
            metadata.databaseOid = (
                await resources(client, metadata)
            ).databaseOid;
            metadata.phase = "restoring";
            await writePrivateJson(metadataPath, metadata);
        });

        const restrictedURL = new URL(config.url);
        restrictedURL.pathname = `/${metadata.database}`;
        restrictedURL.username = metadata.role;
        restrictedURL.password = password;
        const restricted = { ...config, url: restrictedURL };
        await session(restricted, signal, (client) =>
            client.query(
                `REVOKE CONNECT,TEMPORARY ON DATABASE "${metadata.database}" FROM PUBLIC`,
            ),
        );

        // pg_restore never receives the owner login, and RESET ROLE cannot escape this session identity.
        await withDatabaseEnvironment(
            {
                workingDirectory,
                env: {
                    DATABASE_URL: restrictedURL.href,
                    DATABASE_SSL: env.DATABASE_SSL,
                    DATABASE_SSL_CA: env.DATABASE_SSL_CA,
                },
            },
            (childEnv) =>
                runBackupProcess({
                    executable: env.STASH_PG_RESTORE_PATH ?? "pg_restore",
                    args: [
                        "--format=custom",
                        "--no-owner",
                        "--no-acl",
                        "--single-transaction",
                        "--exit-on-error",
                        "--no-password",
                        `--dbname=${childEnv.PGDATABASE}`,
                        options.input,
                    ],
                    env: { ...childEnv, PGAPPNAME: "stash-recovery-restore" },
                    signal,
                    timeoutMs,
                }),
        );
        signal.throwIfAborted();
        const migrations = await session(restricted, signal, async (client) => {
            await client.query("BEGIN READ ONLY");
            const result = await validateCandidate(
                client,
                options.expectedMigrations,
            );
            await client.query("ROLLBACK");
            return result;
        });
        await session(config, signal, async (client) => {
            await resources(client, metadata);
            await client.query(
                `ALTER ROLE "${metadata.role}" NOLOGIN PASSWORD NULL`,
            );
            await client.query(
                `ALTER DATABASE "${metadata.database}" ALLOW_CONNECTIONS false`,
            );
            await client.query(
                "SELECT pg_catalog.pg_terminate_backend(pid) FROM pg_catalog.pg_stat_activity WHERE usesysid=$1",
                [metadata.roleOid],
            );
        });
        metadata.phase = "untrusted";
        await writePrivateJson(metadataPath, metadata);
        signal.throwIfAborted();
        if (metadata.databaseOid === null || metadata.roleOid === null)
            throw new RecoveryDatabaseError("restore_failed");

        return {
            trust: "untrusted",
            database: metadata.database,
            role: metadata.role,
            databaseOid: metadata.databaseOid,
            roleOid: metadata.roleOid,
            metadataPath,
            migrations,
            dispose: () => cleanupRecoveryDatabase({ metadataPath, env }),
        };
    } catch (error) {
        await cleanupRecoveryDatabase({ metadataPath, env });
        if (options.signal.aborted)
            throw new RecoveryDatabaseError("cancelled");
        if (deadline.aborted) throw new RecoveryDatabaseError("timeout");
        throw error instanceof RecoveryDatabaseError
            ? error
            : new RecoveryDatabaseError("restore_failed");
    }
};
