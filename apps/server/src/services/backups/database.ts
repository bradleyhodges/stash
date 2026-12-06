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

interface DatabaseToolOptions {
    workingDirectory: string;
    env?: Environment;
    signal?: AbortSignal;
    timeoutMs?: number;
}

const tmpfsMagic = 0x01021994;
const sharedMemory = "/dev/shm";
const packagedTlsConfiguration = "/app/docker/postgresql-openssl.cnf";
const sharedMemoryUnavailable = new Set([
    "EACCES",
    "EDQUOT",
    "ENOENT",
    "ENOSPC",
    "ENOTDIR",
    "EPERM",
    "EROFS",
]);

/** Keep the password in an unlinked file. Prefer tmpfs where it can store the credential. */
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

    /** A crash can leave an empty file before unlink, but cannot leave a named password file. */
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

    const isTmpfs = await statfs(sharedMemory).then(
        (entry) => entry.type === tmpfsMagic,
        () => false,
    );
    if (isTmpfs) {
        try {
            return await createIn(sharedMemory);
        } catch (error) {
            if (
                !(error instanceof Error) ||
                !("code" in error) ||
                typeof error.code !== "string" ||
                !sharedMemoryUnavailable.has(error.code)
            )
                throw error;
        }
    }
    return createIn(fallbackDirectory);
};

function processEnvironment(): Record<string, string | undefined> {
    const env: Record<string, string | undefined> = {};
    for (const key of [
        "PATH",
        "Path",
        "SystemRoot",
        "SYSTEMROOT",
        "WINDIR",
        "TEMP",
        "TMP",
    ]) {
        if (process.env[key] !== undefined) env[key] = process.env[key];
    }

    return env;
}

/** Give the PostgreSQL tool a password file without putting its contents in arguments or env. */
export async function withDatabaseEnvironment<T>(
    options: Pick<DatabaseToolOptions, "workingDirectory" | "env">,
    operation: (
        env: Record<string, string | undefined>,
        passwordDescriptor?: number,
    ) => Promise<T>,
): Promise<T> {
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
    // libpq can choose GSS encryption ahead of TLS unless the connection disables it.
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

        // Preserve verified TLS when libpq needs plain SCRAM for a hashless certificate signature.
        connection.searchParams.set("channel_binding", channelBinding);
    }

    const directory = await mkdtemp(
        join(resolve(options.workingDirectory), ".database-"),
    );
    let result: { ok: true; value: T } | { ok: false; error: unknown };
    let descriptor: FileHandle | undefined;
    try {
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
        const env: Record<string, string | undefined> = {
            ...processEnvironment(),
            PGDATABASE: connection.href,
            PGPASSFILE: passwordFile,
            PGSSLMODE: database.ssl ? "verify-full" : "disable",
            PGCONNECT_TIMEOUT: "10",
            PGAPPNAME: "stash-backup",
            PGOPTIONS: "-c statement_timeout=0 -c lock_timeout=10000",
        };
        // Only OS loader/process necessities are inherited, never application secrets or PG overrides.
        if (database.ssl) {
            // Apply the image's client preferences without inheriting process-wide OpenSSL overrides.
            if (existsSync(packagedTlsConfiguration))
                env.OPENSSL_CONF = packagedTlsConfiguration;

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
}

/**
 * Dump the entire instance using the migration owner's connection when configured.
 *
 * Runtime roles intentionally cannot read the migration ledger or bypass row-level
 * policies. Never enable row security for a dump: that could silently omit users' data.
 * The selected password still travels only through the private libpq password file.
 */
export const dumpDatabase = async (
    options: DatabaseToolOptions & { output: string | Writable },
): Promise<{ hasWarnings: boolean }> => {
    const source = options.env ?? process.env;

    // Use the same owner credential as startup migrations without broadening runtime access.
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
                timeoutMs: options.timeoutMs ?? 15 * 60_000,
            }),
    );
};

/** Parse the entire dump before restore without connecting to or mutating a database. */
export async function validateDatabaseDump(
    options: DatabaseToolOptions & { input: string | RecoveryDumpInput },
): Promise<void> {
    const { input } = options;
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
        timeoutMs: options.timeoutMs ?? 15 * 60_000,
    });
}
