import { randomBytes } from "node:crypto";
import { lstat } from "node:fs/promises";
import { isAbsolute, join, parse, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { migrationPrefix } from "@repo/database/scripts/migrations.mjs";
import type pg from "pg";
import { z } from "zod";
import type { Environment } from "../../config.js";
import { MAX_BACKUP_ARCHIVE_ENTRY_BYTES } from "../backups/contracts.js";
import { withDatabaseEnvironment } from "../backups/database.js";
import {
    privateDirectory,
    readPrivateJson,
    writePrivateJson,
} from "../backups/private-files.js";
import { runBackupProcess } from "../backups/process.js";
import type { RecoveryDumpInput } from "../backups/staged-dump.js";
import {
    cleanupDatabaseResources,
    configuration,
    createDatabaseResources,
    matchesRecoveryCluster,
    RecoveryDatabaseError,
    recoveryClusterDigest,
    resources,
    session,
    withDatabaseResources,
} from "./database-resources.js";

export { RecoveryDatabaseError } from "./database-resources.js";

const DEFAULT_DATABASE_LIMIT_BYTES = 128 * 1024 ** 3;
const MAX_DATABASE_LIMIT_BYTES = 1024 ** 4;
const DEFAULT_OPERATION_TIMEOUT_MS = 15 * 60_000;
const MAX_OPERATION_TIMEOUT_MS = 3_600_000;
const MAX_MIGRATION_COUNT = 1_000;
const SIZE_CHECK_INTERVAL_MS = 1_000;

const CANDIDATE_METADATA_SCHEMA = z.strictObject({
    version: z.literal(1),
    token: z.string().regex(/^[a-f0-9]{64}$/),
    cluster: recoveryClusterDigest,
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

type Metadata = z.infer<typeof CANDIDATE_METADATA_SCHEMA>;

export interface RecoveryMigration {
    name: string;
    sha512: string;
    sha256: string | null;
}

/** Check the installed migration order and both supported checksum encodings. */
const validMigrationManifest = (
    migrations: readonly RecoveryMigration[],
): boolean =>
    migrations.length > 0 &&
    migrations.length <= MAX_MIGRATION_COUNT &&
    migrations.every(({ name, sha512, sha256 }, index) => {
        // Only the parallel bill and merchant histories share migration numbers
        const previous = migrations[index - 1]?.name ?? "0000-";
        const version = Number(name.slice(0, 4));
        const prior = Number(previous.slice(0, 4));
        const sibling =
            (previous === "0029-bill-transfer-matching.sql" &&
                name === "0029-diagnostics.sql") ||
            (previous === "0030-redbark-transaction-aliases.sql" &&
                name === "0030-transaction-matching-job.sql");

        return (
            /^\d{4}-[a-z0-9-]+\.sql$/.test(name) &&
            (version === prior + 1 || sibling) &&
            /^[a-f0-9]{128}$/.test(sha512) &&
            (sha256 === null || /^[a-f0-9]{64}$/.test(sha256))
        );
    });

interface RestoreDatabaseOptions {
    input: string | RecoveryDumpInput;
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

/** Queries remain on the restricted source session; credentials and connection control never leave this module. */
export interface RecoveryDatabaseReader {
    readonly migrations: readonly RecoveryMigration[];
    readonly signal: AbortSignal;
    query<Row extends pg.QueryResultRow = pg.QueryResultRow>(
        text: string,
        values?: readonly unknown[],
    ): Promise<pg.QueryResult<Row>>;
}

/**
 * Dispose of an untrusted candidate using its own verified journal format.
 *
 * @param options - The candidate metadata path and owner configuration.
 */
export const cleanupRecoveryDatabase = (options: {
    metadataPath: string;
    env?: Environment;
}): Promise<void> =>
    cleanupDatabaseResources({
        ...options,
        parseMetadata: (value) => CANDIDATE_METADATA_SCHEMA.parse(value),
    });

/**
 * Read a sealed untrusted candidate through a restricted, repeatable-read session.
 *
 * @param options - The journal path, installed migrations, cluster settings and lifetime.
 * @param operation - Trusted extraction code using fixed validated queries and reader cancellation.
 *
 * @returns The callback result after the resource is resealed.
 *
 * @remarks Only trusted internal code can use this reader. Awaiting callback settlement
 * prevents rollback from racing writes to the reconstruction target.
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
    const timeoutMs = options.timeoutMs ?? DEFAULT_OPERATION_TIMEOUT_MS;
    let config: ReturnType<typeof configuration>;
    let metadata: Metadata;
    try {
        config = configuration(env);
        if (!isAbsolute(options.metadataPath))
            throw new RecoveryDatabaseError("invalid_configuration");

        metadata = CANDIDATE_METADATA_SCHEMA.parse(
            await readPrivateJson(options.metadataPath),
        );
        if (
            !isAbsolute(options.metadataPath) ||
            !["untrusted", "reading"].includes(metadata.phase) ||
            metadata.databaseOid === null ||
            metadata.roleOid === null ||
            !matchesRecoveryCluster(config, metadata.cluster) ||
            decodeURIComponent(config.url.pathname.slice(1)) ===
                metadata.database ||
            !Number.isSafeInteger(timeoutMs) ||
            timeoutMs < 1 ||
            timeoutMs > MAX_OPERATION_TIMEOUT_MS ||
            !validMigrationManifest(options.expectedMigrations)
        )
            throw new RecoveryDatabaseError("invalid_configuration");
    } catch {
        throw new RecoveryDatabaseError("invalid_configuration");
    }

    if (options.signal.aborted) throw new RecoveryDatabaseError("cancelled");

    return withDatabaseResources(
        {
            config,
            metadata,
            metadataPath: options.metadataPath,
            signal: options.signal,
            timeoutMs,
            activePhase: "reading",
            sealedPhase: "untrusted",
            failureCode: "read_failed",
        },
        (client, signal) =>
            withRecoveryReader(
                client,
                signal,
                options.expectedMigrations,
                operation,
            ),
    );
};

/**
 * Wrap a verified candidate or trusted target session in a read-only snapshot.
 *
 * @param client - The isolated database connection.
 * @param signal - Cancels candidate reads and dependent writes.
 * @param expectedMigrations - The installed migration manifest.
 * @param operation - The callback that consumes the restricted reader.
 *
 * @returns The callback's result after its snapshot has been released.
 */
export const withRecoveryReader = async <T>(
    client: pg.Client,
    signal: AbortSignal,
    expectedMigrations: readonly RecoveryMigration[],
    operation: (reader: RecoveryDatabaseReader) => Promise<T>,
): Promise<T> => {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    let reading = true;
    try {
        const migrations = await validateCandidate(client, expectedMigrations);
        const reader: RecoveryDatabaseReader = {
            migrations,
            signal,
            query: async <Row extends pg.QueryResultRow>(
                text: string,
                values?: readonly unknown[],
            ): Promise<pg.QueryResult<Row>> => {
                if (!reading) throw new RecoveryDatabaseError("read_failed");
                if (signal.aborted)
                    throw new RecoveryDatabaseError("cancelled");

                const result = await client.query<Row>(
                    text,
                    values ? [...values] : undefined,
                );
                if (!reading || signal.aborted)
                    throw new RecoveryDatabaseError("cancelled");

                return result;
            },
        };

        if (signal.aborted) throw new RecoveryDatabaseError("cancelled");

        // Await target-side cancellation before rolling back the shared read snapshot
        const value = await operation(reader);
        if (signal.aborted) throw new RecoveryDatabaseError("cancelled");

        return value;
    } finally {
        reading = false;
        if (!signal.aborted) await client.query("ROLLBACK");
    }
};

/**
 * Verify that an isolated database's ledger matches the installed migration prefix.
 *
 * @param client - The restricted session used to inspect candidate tables.
 * @param expected - The installed manifest with legacy and current checksums.
 *
 * @returns The exact prefix supported by the candidate's data.
 *
 * @throws {RecoveryDatabaseError} If the schema is incompatible or its ledger diverges.
 */
export const validateCandidate = async (
    client: pg.Client,
    expected: readonly RecoveryMigration[],
): Promise<readonly RecoveryMigration[]> => {
    const tables = await client.query<{ relname: string }>(
        "SELECT c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='stash' AND c.relkind='r' AND c.relname = ANY($1::text[])",
        [["user", "user_role", "account", "schema_migration"]],
    );
    const columns = await client.query<{ attname: string }>(
        "SELECT a.attname FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid=a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='stash' AND c.relname='schema_migration' AND a.atttypid=25 AND a.attname IN ('name','sha256','sha512') AND NOT a.attisdropped",
    );
    const names = new Set(columns.rows.map(({ attname }) => attname));
    if (tables.rowCount !== 4 || !names.has("name") || !names.has("sha256"))
        throw new RecoveryDatabaseError("incompatible_dump");

    // Require the checksum format declared by the archived table without hash fallback
    const current = names.has("sha512");
    const rows = (
        await client.query<{ name: string; checksum: string | null }>(
            current
                ? 'SELECT name,sha512 AS checksum FROM ONLY stash.schema_migration ORDER BY name COLLATE "C" LIMIT $1'
                : 'SELECT name,sha256 AS checksum FROM ONLY stash.schema_migration ORDER BY name COLLATE "C" LIMIT $1',
            [expected.length + 1],
        )
    ).rows;
    // Resolve a known history before comparing each digest with the installed source
    const prefix = migrationPrefix(
        expected,
        rows.map((row) => row.name),
    );
    if (
        !prefix ||
        current !== (prefix[rows.length - 1].sha256 === null) ||
        rows.some(
            (row, index) =>
                row.checksum === null ||
                row.checksum !==
                    (current ? prefix[index].sha512 : prefix[index].sha256),
        )
    )
        throw new RecoveryDatabaseError("incompatible_dump");

    return prefix;
};

/**
 * Monitor the isolated database size and cancel a restore that exceeds its budget.
 *
 * @param config - The owner configuration used for size queries.
 * @param databaseOid - Identifies the owned candidate database.
 * @param byteLimit - The admitted maximum candidate size.
 * @param signal - The restore lifetime.
 * @param restore - Runs pg_restore with the combined operation and budget signal.
 */
const withDatabaseSizeLimit = async (
    config: ReturnType<typeof configuration>,
    databaseOid: number,
    byteLimit: number,
    signal: AbortSignal,
    restore: (signal: AbortSignal) => Promise<unknown>,
): Promise<void> => {
    await session(config, signal, async (client) => {
        /** Verify the candidate still exists and fits its configured byte limit. */
        const check = async (): Promise<void> => {
            const { rows } = await client.query<{ bytes: string | null }>(
                "SELECT pg_catalog.pg_database_size($1::oid)::text AS bytes",
                [databaseOid],
            );
            const bytes = rows[0]?.bytes;
            if (typeof bytes !== "string" || !/^\d+$/.test(bytes))
                throw new RecoveryDatabaseError("restore_failed");
            if (BigInt(bytes) > BigInt(byteLimit))
                throw new RecoveryDatabaseError("database_size_limit");
        };

        await check();

        // Give monitor shutdown its own signal so it cannot cancel a completed restore
        const stopped = new AbortController();
        const oversized = new AbortController();
        const interval = AbortSignal.any([signal, stopped.signal]);
        const checks = (async () => {
            try {
                while (!interval.aborted) {
                    await sleep(SIZE_CHECK_INTERVAL_MS, undefined, {
                        signal: interval,
                        ref: false,
                    });
                    await check();
                }
            } catch (error) {
                if (!interval.aborted) oversized.abort(error);
            }
        })();
        try {
            await restore(AbortSignal.any([signal, oversized.signal]));
        } catch (error) {
            if (oversized.signal.aborted) throw oversized.signal.reason;
            throw error;
        } finally {
            stopped.abort();
            await checks;
        }

        // Check for growth between the last observation and process completion
        signal.throwIfAborted();
        oversized.signal.throwIfAborted();
        await check();
    });
};

/**
 * Restore untrusted archive SQL directly as a fresh restricted login in a disposable database.
 *
 * @param options - The bounded native dump, installed manifest and private workspace.
 *
 * @returns A sealed untrusted candidate with explicit cleanup.
 *
 * @throws {RecoveryDatabaseError} If validation, resource creation or restore fails.
 *
 * @remarks Matching migrations do not authorize running archive SQL as the owner.
 */
export const restoreRecoveryDatabase = async (
    options: RestoreDatabaseOptions,
): Promise<RecoveryDatabaseCandidate> => {
    const { input } = options;
    const env = options.env ?? process.env;
    let config: ReturnType<typeof configuration>;
    const timeoutMs = options.timeoutMs ?? DEFAULT_OPERATION_TIMEOUT_MS;
    const workingDirectory = resolve(options.workingDirectory);
    const rawLimit = env.STASH_RECOVERY_DATABASE_MAX_BYTES;
    const byteLimit =
        rawLimit === undefined
            ? DEFAULT_DATABASE_LIMIT_BYTES
            : Number(rawLimit);
    try {
        config = configuration(env);
        if (
            (typeof input === "string" && !isAbsolute(input)) ||
            !isAbsolute(options.workingDirectory) ||
            workingDirectory === parse(workingDirectory).root ||
            !Number.isSafeInteger(timeoutMs) ||
            timeoutMs < 1 ||
            timeoutMs > MAX_OPERATION_TIMEOUT_MS ||
            (rawLimit !== undefined && !/^\d+$/.test(rawLimit)) ||
            !Number.isSafeInteger(byteLimit) ||
            byteLimit < 1 ||
            byteLimit > MAX_DATABASE_LIMIT_BYTES ||
            !validMigrationManifest(options.expectedMigrations)
        )
            throw new RecoveryDatabaseError("invalid_configuration");
    } catch {
        throw new RecoveryDatabaseError("invalid_configuration");
    }

    if (options.signal.aborted) throw new RecoveryDatabaseError("cancelled");

    // Reject unsupported source files and sizes before creating any isolated resources
    try {
        const metadata = typeof input === "string" ? await lstat(input) : null;
        const size = typeof input === "string" ? metadata?.size : input.size;
        if (
            (metadata && (!metadata.isFile() || metadata.isSymbolicLink())) ||
            size === undefined ||
            !Number.isSafeInteger(size) ||
            size < 5 ||
            size > MAX_BACKUP_ARCHIVE_ENTRY_BYTES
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
        // Keep the cleanup lock private to the journal while publishing the ownership marker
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
        await createDatabaseResources(
            config,
            metadata,
            metadataPath,
            password,
            signal,
        );
        metadata.phase = "restoring";
        await writePrivateJson(metadataPath, metadata);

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

        // Give pg_restore only the restricted login so role resets cannot gain owner authority
        if (metadata.databaseOid === null)
            throw new RecoveryDatabaseError("restore_failed");
        const databaseOid = metadata.databaseOid;
        await withDatabaseEnvironment(
            {
                workingDirectory,
                env: {
                    DATABASE_URL: restrictedURL.href,
                    DATABASE_SSL: env.DATABASE_SSL,
                    DATABASE_SSL_CA: env.DATABASE_SSL_CA,
                    STASH_PG_CHANNEL_BINDING: env.STASH_PG_CHANNEL_BINDING,
                },
            },
            (childEnv, passwordDescriptor) =>
                withDatabaseSizeLimit(
                    config,
                    databaseOid,
                    byteLimit,
                    signal,
                    (restoreSignal) =>
                        runBackupProcess({
                            executable:
                                env.STASH_PG_RESTORE_PATH ?? "pg_restore",
                            args: [
                                "--format=custom",
                                "--no-owner",
                                "--no-acl",
                                "--single-transaction",
                                "--exit-on-error",
                                "--no-password",
                                `--dbname=${childEnv.PGDATABASE}`,
                                ...(typeof input === "string" ? [input] : []),
                            ],
                            env: {
                                ...childEnv,
                                PGAPPNAME: "stash-recovery-restore",
                            },
                            passwordDescriptor,
                            input:
                                typeof input === "string"
                                    ? undefined
                                    : (signal) => input.stream(signal),
                            signal: restoreSignal,
                            timeoutMs,
                        }),
                ),
        );

        // Validate the ledger through the restricted login before sealing its access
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
            dispose: (): Promise<void> =>
                cleanupRecoveryDatabase({ metadataPath, env }),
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
