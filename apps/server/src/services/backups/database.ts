import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Writable } from "node:stream";

import { connectionSettings } from "@repo/database/connection-settings";

import type { Environment } from "../../config.js";
import { runBackupProcess } from "./process.js";
import type { RecoveryDumpInput } from "./staged-dump.js";

interface DatabaseToolOptions {
    workingDirectory: string;
    env?: Environment;
    signal?: AbortSignal;
    timeoutMs?: number;
}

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

/** Keep PostgreSQL passwords out of arguments and the child environment. */
export async function withDatabaseEnvironment<T>(
    options: Pick<DatabaseToolOptions, "workingDirectory" | "env">,
    operation: (env: Record<string, string | undefined>) => Promise<T>,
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
    const directory = await mkdtemp(
        join(resolve(options.workingDirectory), ".database-"),
    );
    let result: { ok: true; value: T } | { ok: false; error: unknown };
    try {
        const passwordFile = join(directory, "pgpass");
        await writeFile(
            passwordFile,
            `*:*:*:*:${password.replaceAll("\\", "\\\\").replaceAll(":", "\\:")}\n`,
            { mode: 0o600, flag: "wx" },
        );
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
            if (database.ssl.ca) {
                env.PGSSLROOTCERT = join(directory, "root.crt");
                await writeFile(env.PGSSLROOTCERT, database.ssl.ca, {
                    mode: 0o600,
                    flag: "wx",
                });
            } else env.PGSSLROOTCERT = "system";
        }
        result = { ok: true, value: await operation(env) };
    } catch (error) {
        result = { ok: false, error };
    }
    try {
        await rm(directory, { recursive: true, force: true });
    } catch (cleanupError) {
        throw new AggregateError(
            [...(result.ok ? [] : [result.error]), cleanupError],
            "Temporary database credentials could not be removed",
        );
    }
    if (!result.ok) throw result.error;

    return result.value;
}

/**
 * Dump the entire instance using the migration owner's connection when configured.
 *
 * Runtime roles intentionally cannot read the migration ledger or bypass row-level
 * policies. Never enable row security for a dump: that could silently omit users' data.
 * The selected password still travels only through the private temporary password file.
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
        (env) =>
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
