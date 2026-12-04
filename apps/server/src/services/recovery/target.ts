import { randomBytes } from "node:crypto";
import { isAbsolute, join, parse, resolve } from "node:path";

import {
    migrateDatabase,
    migrationManifest,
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

const targetSchema = z.strictObject({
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
type TargetMetadata = z.infer<typeof targetSchema>;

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

/** Keep explicit disposal independent from the cancelled preparation lifetime. */
export const cleanupRecoveryTarget = (options: {
    metadataPath: string;
    env?: Environment;
}): Promise<void> =>
    cleanupDatabaseResources({
        ...options,
        parseMetadata: (value) => targetSchema.parse(value),
    });

/** Limit resource lifetime without accepting caller-supplied SQL or migration paths. */
const timeout = (value: number | undefined): number => {
    const result = value ?? 15 * 60_000;
    if (!Number.isSafeInteger(result) || result < 1 || result > 3_600_000)
        throw new RecoveryDatabaseError("invalid_configuration");
    return result;
};

/**
 * Build a new isolated target solely from the application's installed migration resources.
 * The source's claimed prefix must exactly match those trusted bytes. No archived SQL is executed.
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
        config = configuration(env);
        timeoutMs = timeout(options.timeoutMs);
        installed = await migrationManifest();
        if (
            !isAbsolute(options.workingDirectory) ||
            directory === parse(directory).root ||
            !options.migrations.length ||
            options.migrations.length > installed.length ||
            options.migrations.some(
                (migration, index) =>
                    migration.name !== installed[index].name ||
                    migration.sha512 !== installed[index].sha512 ||
                    migration.sha256 !== installed[index].sha256,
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
    try {
        await privateDirectory(directory);
        await writePrivateJson(metadataPath, metadata);
    } catch {
        throw new RecoveryDatabaseError("target_failed");
    }
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any([options.signal, deadline]);
    try {
        // Normal trusted startup creates stash_app. Never let recovery create or modify global memberships.
        await session(config, signal, async (client) => {
            const ready = await client.query(
                "SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='stash_app'",
            );
            if (!ready.rowCount)
                throw new RecoveryDatabaseError("invalid_configuration");
        });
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
                    through: options.migrations.at(-1)?.name,
                });
                const actual = await validateCandidate(client, installed);
                if (actual.length !== options.migrations.length)
                    throw new RecoveryDatabaseError("target_failed");
                return actual;
            },
            125_000,
        );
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
            dispose: () => cleanupRecoveryTarget({ metadataPath, env }),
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
 * The callback owns BEGIN/COMMIT/ROLLBACK and must cooperate with signal for any other I/O.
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
        metadata = targetSchema.parse(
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
            queryTimeoutMs: 125_000,
        },
        async (client, signal) => {
            const migrations = await validateCandidate(client, installed);
            return operation({ client, signal, migrations });
        },
    );
};

/** Reopen a prepared target through the same bounded read-only adapter used by trusted copying code. */
export const readRecoveryTarget = <T>(
    options: TargetAccessOptions,
    operation: (reader: RecoveryDatabaseReader) => Promise<T>,
): Promise<T> =>
    withRecoveryTarget(options, ({ client, signal, migrations }) =>
        withRecoveryReader(client, signal, migrations, operation),
    );
