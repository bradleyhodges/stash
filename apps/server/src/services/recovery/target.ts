import { randomBytes } from "node:crypto";
import { isAbsolute, join, parse, resolve } from "node:path";
import {
    migrateDatabase,
    migrationManifest,
    migrationPrefix,
} from "@repo/database/scripts/migrations.mjs";
import type pg from "pg";
import { z } from "zod";
import type { Environment } from "../../config.js";
import {
    privateDirectory,
    readPrivateJson,
    writePrivateJson,
} from "../backups/private-files.js";
import {
    type RecoveryDatabaseReader,
    type RecoveryMigration,
    validateCandidate,
    withRecoveryReader,
} from "./database.js";
import {
    cleanupDatabaseResources,
    configuration,
    createDatabaseResources,
    matchesRecoveryCluster,
    RecoveryDatabaseError,
    recoveryClusterDigest,
    sealCandidate,
    session,
    withDatabaseResources,
} from "./database-resources.js";

const DEFAULT_TARGET_TIMEOUT_MS = 15 * 60_000;
const MAX_TARGET_TIMEOUT_MS = 3_600_000;
const TARGET_QUERY_TIMEOUT_MS = 125_000;

const TARGET_METADATA_SCHEMA = z.strictObject({
    version: z.literal(1),
    kind: z.literal("trusted-target"),
    token: z.string().regex(/^[a-f0-9]{64}$/),
    cluster: recoveryClusterDigest,
    lockKey: z.tuple([
        z.number().int().min(-2147483648).max(2147483647),
        z.number().int().min(-2147483648).max(2147483647),
    ]),
    database: z.string().regex(/^stash_target_[a-f0-9]{32}$/),
    role: z.string().regex(/^stash_target_role_[a-f0-9]{32}$/),
    databaseOid: z.number().int().positive().nullable(),
    roleOid: z.number().int().positive().nullable(),
    phase: z.enum(["creating", "initializing", "ready", "working"]),
});

type TargetMetadata = z.infer<typeof TARGET_METADATA_SCHEMA>;

/** An installed schema, not a claim that copied data has been validated or promoted. */
export interface RecoveryTarget {
    trust: "trusted-schema";
    database: string;
    role: string;
    databaseOid: number;
    roleOid: number;
    metadataPath: string;
    migrations: readonly RecoveryMigration[];
    dispose(): Promise<void>;
}

interface TargetAccessOptions {
    metadataPath: string;
    env?: Environment;
    signal: AbortSignal;
    timeoutMs?: number;
}

/** Only trusted internal code receives this client; its transaction belongs to the callback. */
export interface RecoveryTargetSession {
    client: pg.Client;
    signal: AbortSignal;
    /** Freshly checked installed prefix at callback entry; upgrades require a new session to observe it. */
    migrations: readonly RecoveryMigration[];
}

/**
 * Dispose of a journalled trusted target under a separate cleanup lifetime.
 *
 * @param options - The metadata path and owner database configuration.
 */
export const cleanupRecoveryTarget = (options: {
    metadataPath: string;
    env?: Environment;
}): Promise<void> =>
    cleanupDatabaseResources({
        ...options,
        parseMetadata: (value) => TARGET_METADATA_SCHEMA.parse(value),
    });

/** Limit resource lifetime without accepting caller-supplied SQL or migration paths. */
const timeout = (value: number | undefined): number => {
    const result = value ?? DEFAULT_TARGET_TIMEOUT_MS;
    if (
        !Number.isSafeInteger(result) ||
        result < 1 ||
        result > MAX_TARGET_TIMEOUT_MS
    )
        throw new RecoveryDatabaseError("invalid_configuration");

    return result;
};

/**
 * Build a new isolated target solely from the application's installed migration resources.
 *
 * @param options - The private workspace, trusted migration prefix and lifetime.
 *
 * @returns A sealed target journalled for later access or cleanup.
 *
 * @throws {RecoveryDatabaseError} If configuration, schema creation or sealing fails.
 *
 * @remarks The source's migration prefix must match the installed bytes exactly.
 */
export const createRecoveryTarget = async (options: {
    workingDirectory: string;
    migrations: readonly RecoveryMigration[];
    env?: Environment;
    signal: AbortSignal;
    timeoutMs?: number;
}): Promise<RecoveryTarget> => {
    const env = options.env ?? process.env;
    let config: ReturnType<typeof configuration>;
    let installed: readonly RecoveryMigration[];
    let timeoutMs: number;
    const directory = resolve(options.workingDirectory);
    try {
        // Check each claimed migration against the installed manifest before allocating resources
        config = configuration(env);
        timeoutMs = timeout(options.timeoutMs);
        installed = await migrationManifest();
        const prefix = migrationPrefix(
            installed,
            options.migrations.map(({ name }) => name),
        );
        if (
            !isAbsolute(options.workingDirectory) ||
            directory === parse(directory).root ||
            !prefix ||
            options.migrations.some(
                (migration, index) =>
                    migration.sha512 !== prefix[index].sha512 ||
                    migration.sha256 !== prefix[index].sha256,
            )
        )
            throw new RecoveryDatabaseError("invalid_configuration");
    } catch {
        throw new RecoveryDatabaseError("invalid_configuration");
    }

    if (options.signal.aborted) throw new RecoveryDatabaseError("cancelled");
    const suffix = randomBytes(16).toString("hex");
    const lock = randomBytes(8);
    const metadata: TargetMetadata = {
        version: 1,
        kind: "trusted-target",
        token: randomBytes(32).toString("hex"),
        cluster: config.cluster,
        lockKey: [lock.readInt32BE(0), lock.readInt32BE(4)],
        database: `stash_target_${suffix}`,
        role: `stash_target_role_${suffix}`,
        databaseOid: null,
        roleOid: null,
        phase: "creating",
    };
    const metadataPath = join(directory, `target-${suffix}.json`);

    // Publish resource identity first so an interrupted creation can be recovered
    try {
        await privateDirectory(directory);
        await writePrivateJson(metadataPath, metadata);
    } catch {
        throw new RecoveryDatabaseError("target_failed");
    }

    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any([options.signal, deadline]);
    try {
        // Require the runtime role from trusted startup without altering its global memberships
        await session(config, signal, async (client) => {
            const ready = await client.query(
                "SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='stash_app'",
            );
            if (!ready.rowCount)
                throw new RecoveryDatabaseError("invalid_configuration");
        });

        // Install schema as an isolated owner using only the validated migration prefix
        const password = randomBytes(32).toString("hex");
        await createDatabaseResources(
            config,
            metadata,
            metadataPath,
            password,
            signal,
        );
        metadata.phase = "initializing";
        await writePrivateJson(metadataPath, metadata);
        const url = new URL(config.url);
        url.pathname = `/${metadata.database}`;
        url.username = metadata.role;
        url.password = password;
        const migrations = await session(
            { ...config, url },
            signal,
            async (client) => {
                await client.query(
                    `REVOKE CONNECT,TEMPORARY ON DATABASE "${metadata.database}" FROM PUBLIC`,
                );
                await migrateDatabase(client, {
                    through: options.migrations.map(({ name }) => name),
                });
                const actual = await validateCandidate(client, installed);
                if (actual.length !== options.migrations.length)
                    throw new RecoveryDatabaseError("target_failed");

                return actual;
            },
            TARGET_QUERY_TIMEOUT_MS,
        );

        // Seal temporary credentials and persist verified identities before exposing the target
        await session(config, signal, (client) =>
            sealCandidate(client, metadata),
        );
        metadata.phase = "ready";
        await writePrivateJson(metadataPath, metadata);
        signal.throwIfAborted();
        if (metadata.databaseOid === null || metadata.roleOid === null)
            throw new RecoveryDatabaseError("target_failed");

        return {
            trust: "trusted-schema",
            database: metadata.database,
            role: metadata.role,
            databaseOid: metadata.databaseOid,
            roleOid: metadata.roleOid,
            metadataPath,
            migrations,
            dispose: (): Promise<void> =>
                cleanupRecoveryTarget({ metadataPath, env }),
        };
    } catch (error) {
        await cleanupRecoveryTarget({ metadataPath, env });
        if (options.signal.aborted)
            throw new RecoveryDatabaseError("cancelled");
        if (deadline.aborted) throw new RecoveryDatabaseError("timeout");
        throw error instanceof RecoveryDatabaseError
            ? error
            : new RecoveryDatabaseError("target_failed");
    }
};

/**
 * Reopen only a verified trusted target, then reseal after callback settlement on every outcome.
 *
 * @param options - The journal path, configured cluster and operation lifetime.
 * @param operation - The callback that owns its transaction and observes cancellation.
 *
 * @returns The result of working with the protected trusted-schema target.
 */
export const withRecoveryTarget = async <T>(
    options: TargetAccessOptions,
    operation: (target: RecoveryTargetSession) => Promise<T>,
): Promise<T> => {
    let metadata: TargetMetadata;
    let config: ReturnType<typeof configuration>;
    let installed: readonly RecoveryMigration[];
    let timeoutMs: number;
    try {
        config = configuration(options.env ?? process.env);
        timeoutMs = timeout(options.timeoutMs);
        if (!isAbsolute(options.metadataPath))
            throw new RecoveryDatabaseError("invalid_configuration");
        metadata = TARGET_METADATA_SCHEMA.parse(
            await readPrivateJson(options.metadataPath),
        );
        if (
            !["ready", "working"].includes(metadata.phase) ||
            metadata.databaseOid === null ||
            metadata.roleOid === null ||
            !matchesRecoveryCluster(config, metadata.cluster) ||
            decodeURIComponent(config.url.pathname.slice(1)) ===
                metadata.database
        )
            throw new RecoveryDatabaseError("invalid_configuration");

        installed = await migrationManifest();
    } catch {
        throw new RecoveryDatabaseError("invalid_configuration");
    }

    return withDatabaseResources(
        {
            config,
            metadata,
            metadataPath: options.metadataPath,
            signal: options.signal,
            timeoutMs,
            activePhase: "working",
            sealedPhase: "ready",
            failureCode: "target_failed",
            queryTimeoutMs: TARGET_QUERY_TIMEOUT_MS,
        },
        async (client, signal) => {
            const migrations = await validateCandidate(client, installed);

            return operation({ client, signal, migrations });
        },
    );
};

/**
 * Reopen a prepared target through the bounded table-data reader.
 *
 * @param options - The verified target journal and access lifetime.
 * @param operation - Reads data through the stable read-only snapshot.
 *
 * @returns The reader callback's result.
 */
export const readRecoveryTarget = <T>(
    options: TargetAccessOptions,
    operation: (reader: RecoveryDatabaseReader) => Promise<T>,
): Promise<T> =>
    withRecoveryTarget(options, ({ client, signal, migrations }) =>
        withRecoveryReader(client, signal, migrations, operation),
    );
