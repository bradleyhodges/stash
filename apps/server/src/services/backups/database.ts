import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import {
    type FileHandle,
    mkdtemp,
    open,
    rm,
    stat,
    statfs,
    unlink,
    writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Writable } from "node:stream";
import { connectionSettings } from "@repo/database/connection-settings";
import type { Environment } from "../../config.js";
import { childPasswordDescriptor, runBackupProcess } from "./process.js";
import type { RecoveryDumpInput } from "./staged-dump.js";

const TMPFS_MAGIC = 0x01021994;
const SHARED_MEMORY = "/dev/shm";
const PACKAGED_TLS_CONFIGURATION = "/app/docker/postgresql-openssl.cnf";
const DATABASE_TOOL_TIMEOUT_MS = 15 * 60_000;

const PROCESS_ENV_KEYS = [
    "PATH",
    "Path",
    "SystemRoot",
    "SYSTEMROOT",
    "WINDIR",
    "TEMP",
    "TMP",
];

interface DatabaseToolOptions {
    workingDirectory: string;
    env?: Environment;
    signal?: AbortSignal;
    timeoutMs?: number;
}

const SHARED_MEMORY_UNAVAILABLE = new Set([
    "EACCES",
    "EDQUOT",
    "ENOENT",
    "ENOSPC",
    "ENOTDIR",
    "EPERM",
    "EROFS",
]);

/**
 * Open an unlinked password descriptor on platforms with procfs descriptors.
 *
 * @param fallbackDirectory - The private work directory used when tmpfs is unavailable.
 * @param password - The encoded libpq password line.
 *
 * @returns The owned descriptor or undefined when the platform needs a named file.
 */
const openAnonymousPasswordFile = async (
    fallbackDirectory: string,
    password: Buffer,
): Promise<FileHandle | undefined> => {
    if (
        process.platform !== "linux" ||
        !(await stat("/proc/self/fd").then(
            (entry) => entry.isDirectory(),
            () => false,
        ))
    )
        return undefined;

    /**
     * Open and unlink a private file before writing the password bytes.
     *
     * @param directory - The location where the file is opened and immediately unlinked.
     *
     * @returns The descriptor holding the password line.
     */
    const createIn = async (directory: string): Promise<FileHandle> => {
        const path = join(directory, `.stash-pgpass-${randomUUID()}`);
        const file = await open(path, "wx+", 0o600);
        try {
            await unlink(path);
            await file.writeFile(password);
            return file;
        } catch (error) {
            await file.close();
            throw error;
        }
    };

    // Prefer memory storage and fall back only for known availability failures
    const isTmpfs = await statfs(SHARED_MEMORY).then(
        (entry) => entry.type === TMPFS_MAGIC,
        () => false,
    );
    if (isTmpfs) {
        try {
            return await createIn(SHARED_MEMORY);
        } catch (error) {
            if (
                !(error instanceof Error) ||
                !("code" in error) ||
                typeof error.code !== "string" ||
                !SHARED_MEMORY_UNAVAILABLE.has(error.code)
            )
                throw error;
        }
    }

    return createIn(fallbackDirectory);
};

/** Keep native executable lookup and OS loader settings separate from application secrets. */
const processEnvironment = (): Record<string, string | undefined> => {
    const env: Record<string, string | undefined> = {};
    for (const key of PROCESS_ENV_KEYS) {
        if (process.env[key] !== undefined) env[key] = process.env[key];
    }

    return env;
};

/**
 * Give a PostgreSQL tool a private password file and verified TLS settings.
 *
 * @param options - The connection environment and private work directory.
 * @param operation - Runs the tool with the sanitized environment and optional inherited descriptor.
 *
 * @returns The result of the native operation.
 *
 * @throws {Error} If configuration, execution or temporary credential cleanup fails.
 */
export const withDatabaseEnvironment = async <T>(
    options: Pick<DatabaseToolOptions, "workingDirectory" | "env">,
    operation: (
        env: Record<string, string | undefined>,
        passwordDescriptor?: number,
    ) => Promise<T>,
): Promise<T> => {
    // Reject connection URL parameters that could replace the private credential source
    const source = options.env ?? process.env;
    const { url, options: database } = connectionSettings(source);
    const connection = new URL(url);
    if (
        [...connection.searchParams.keys()].some((key) =>
            ["password", "passfile", "service", "servicefile"].includes(
                key.toLowerCase(),
            ),
        )
    )
        throw new Error(
            "Database backup URL contains unsupported credential overrides",
        );

    let password: string;
    try {
        password = decodeURIComponent(connection.password);
    } catch {
        throw new Error("Database password encoding is invalid");
    }
    if (
        password.includes("\n") ||
        password.includes("\r") ||
        password.includes("\0")
    )
        throw new Error(
            "Database password cannot be represented in a PostgreSQL password file",
        );

    connection.password = "";

    // Disable GSS encryption when the selected connection requires verified TLS
    if (database.ssl) connection.searchParams.set("gssencmode", "disable");

    const channelBinding = source.STASH_PG_CHANNEL_BINDING;
    if (channelBinding) {
        if (!["disable", "prefer", "require"].includes(channelBinding))
            throw new Error(
                "STASH_PG_CHANNEL_BINDING must be disable, prefer or require",
            );
        if (!database.ssl)
            throw new Error("STASH_PG_CHANNEL_BINDING requires verified TLS");
        if (
            connection.searchParams
                .getAll("channel_binding")
                .some((policy) => policy !== channelBinding)
        )
            throw new Error(
                "STASH_PG_CHANNEL_BINDING conflicts with the database URL",
            );

        // Preserve verified TLS when libpq needs plain SCRAM for a hashless certificate signature
        connection.searchParams.set("channel_binding", channelBinding);
    }

    // Give this operation an isolated location for libpq credential material
    const directory = await mkdtemp(
        join(resolve(options.workingDirectory), ".database-"),
    );
    let result: { ok: true; value: T } | { ok: false; error: unknown };
    let descriptor: FileHandle | undefined;
    try {
        // Keep the password out of argv and the environment, using procfs when supported
        let passwordFile = join(directory, "pgpass");
        const passwordLine = Buffer.from(
            `*:*:*:*:${password.replaceAll("\\", "\\\\").replaceAll(":", "\\:")}\n`,
        );
        try {
            descriptor = await openAnonymousPasswordFile(
                directory,
                passwordLine,
            );
            if (descriptor)
                passwordFile = `/proc/self/fd/${childPasswordDescriptor}`;
            else
                await writeFile(passwordFile, passwordLine, {
                    mode: 0o600,
                    flag: "wx",
                });
        } finally {
            passwordLine.fill(0);
        }

        // Build the child environment from the OS allowlist and explicit connection settings
        const env: Record<string, string | undefined> = {
            ...processEnvironment(),
            PGDATABASE: connection.href,
            PGPASSFILE: passwordFile,
            PGSSLMODE: database.ssl ? "verify-full" : "disable",
            PGCONNECT_TIMEOUT: "10",
            PGAPPNAME: "stash-backup",
            PGOPTIONS: "-c statement_timeout=0 -c lock_timeout=10000",
        };
        if (database.ssl) {
            // Apply the packaged OpenSSL preferences without inheriting process-wide settings
            if (existsSync(PACKAGED_TLS_CONFIGURATION))
                env.OPENSSL_CONF = PACKAGED_TLS_CONFIGURATION;

            if (database.ssl.ca) {
                env.PGSSLROOTCERT = join(directory, "root.crt");
                await writeFile(env.PGSSLROOTCERT, database.ssl.ca, {
                    mode: 0o600,
                    flag: "wx",
                });
            } else env.PGSSLROOTCERT = "system";
        }

        result = { ok: true, value: await operation(env, descriptor?.fd) };
    } catch (error) {
        result = { ok: false, error };
    }

    // Preserve the native failure if descriptor or directory cleanup also fails
    const cleanup = await Promise.allSettled([
        descriptor?.close(),
        rm(directory, { recursive: true, force: true }),
    ]);
    const cleanupErrors = cleanup.flatMap((entry) =>
        entry.status === "rejected" ? [entry.reason] : [],
    );
    if (cleanupErrors.length)
        throw new AggregateError(
            [...(result.ok ? [] : [result.error]), ...cleanupErrors],
            "Temporary database credentials could not be removed",
        );
    if (!result.ok) throw result.error;

    return result.value;
};

/**
 * Dump the entire instance using the migration owner's connection when configured.
 *
 * @param options - The native tool, connection context and dump destination.
 *
 * @returns Whether PostgreSQL emitted diagnostic output while dumping.
 *
 * @remarks
 *
 * Runtime roles intentionally cannot read the migration ledger or bypass row-level
 * policies. Never enable row security for a dump: that could silently omit users' data.
 * The selected password still travels only through the private libpq password file.
 */
export const dumpDatabase = async (
    options: DatabaseToolOptions & { output: string | Writable },
): Promise<{ hasWarnings: boolean }> => {
    const source = options.env ?? process.env;

    // Use the startup migration owner when configured without broadening runtime access
    const backupEnvironment =
        source.MIGRATION_DATABASE_URL === undefined
            ? source
            : {
                  ...source,
                  DATABASE_URL: source.MIGRATION_DATABASE_URL,
                  STASH_DATABASE_URL_FILE: undefined,
              };

    return withDatabaseEnvironment(
        { ...options, env: backupEnvironment },
        (env, passwordDescriptor) =>
            runBackupProcess({
                executable:
                    options.env?.STASH_PG_DUMP_PATH ??
                    process.env.STASH_PG_DUMP_PATH ??
                    "pg_dump",
                args: [
                    "--format=custom",
                    "--compress=0",
                    "--no-owner",
                    "--no-acl",
                    "--no-password",
                    "--lock-wait-timeout=10000",
                    `--dbname=${env.PGDATABASE}`,
                ],
                env,
                passwordDescriptor,
                output: options.output,
                signal: options.signal,
                timeoutMs: options.timeoutMs ?? DATABASE_TOOL_TIMEOUT_MS,
            }),
    );
};

/**
 * Ask pg_restore to parse the complete dump before connecting for restoration.
 *
 * @param options - The dump path or staged reader and the validator's process limits.
 *
 * @throws {Error} If the native tool rejects the dump or validation is cancelled.
 */
export const validateDatabaseDump = async (
    options: DatabaseToolOptions & { input: string | RecoveryDumpInput },
): Promise<void> => {
    const { input } = options;

    // Decode the native archive to stdout without supplying a database connection
    await runBackupProcess({
        executable:
            options.env?.STASH_PG_RESTORE_PATH ??
            process.env.STASH_PG_RESTORE_PATH ??
            "pg_restore",
        args: [
            "--format=custom",
            "--no-owner",
            "--no-acl",
            "--file=-",
            ...(typeof input === "string" ? [resolve(input)] : []),
        ],
        env: processEnvironment(),
        input:
            typeof input === "string"
                ? undefined
                : (signal) => input.stream(signal),
        signal: options.signal,
        timeoutMs: options.timeoutMs ?? DATABASE_TOOL_TIMEOUT_MS,
    });
};
