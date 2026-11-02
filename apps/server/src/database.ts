import { setTimeout as delay } from "node:timers/promises";

import { connectionSettings } from "@repo/database/connection-settings";
import { migrateDatabase } from "@repo/database/scripts/migrations.mjs";
import pg from "pg";

import type { Environment } from "./config.js";
import { DatabaseBusyError } from "./diagnostics.js";
import type { RuntimeDependencies } from "./lifecycle.js";

/** Dedicated, cancellable sessions keep migration ownership separate from public reads. */
export function createDatabaseDependencies(
    env: Environment = process.env,
): RuntimeDependencies & {
    postgresVersion(signal: AbortSignal): Promise<string>;
} {
    const clients = new Map<
        pg.Client,
        { end: () => Promise<void>; control: boolean }
    >();
    let closed = false;
    async function session<T>(
        signal: AbortSignal,
        purpose: "probe" | "migration" | "setup" | "quiescence",
        operation: (client: pg.Client) => Promise<T>,
    ): Promise<T> {
        signal.throwIfAborted();
        if (closed) throw new Error("Database unavailable");
        const control = purpose !== "setup";
        const used = [...clients.values()].filter(
            (client) => client.control === control,
        ).length;
        if (used >= (control ? 2 : 20)) throw new DatabaseBusyError();
        const migration = purpose === "migration";
        const settings = connectionSettings(
            migration
                ? {
                      ...env,
                      DATABASE_URL:
                          env.MIGRATION_DATABASE_URL ?? env.DATABASE_URL,
                  }
                : env,
        );
        const client = new pg.Client({
            connectionString: settings.url,
            ssl:
                typeof settings.options.ssl === "object"
                    ? settings.options.ssl
                    : false,
            connectionTimeoutMillis: Math.min(
                (settings.options.connect_timeout ?? 10) * 1000,
                10_000,
            ),
            query_timeout: migration
                ? 125_000
                : settings.statementTimeout + 1000,
            statement_timeout: settings.statementTimeout,
            lock_timeout: settings.lockTimeout,
            idle_in_transaction_session_timeout: settings.transactionTimeout,
            application_name: migration ? "stash-core-migrate" : "stash-core",
        });
        let ending: Promise<void> | undefined;
        const end = () => {
            ending ??= client.end();

            return ending;
        };
        clients.set(client, { end, control });
        const cancel = () => {
            void end().catch(() => {});
        };
        // A disconnected idle session must not become an uncaught EventEmitter error.
        client.on("error", cancel);
        signal.addEventListener("abort", cancel, { once: true });
        try {
            await client.connect();
            signal.throwIfAborted();

            return await operation(client);
        } finally {
            signal.removeEventListener("abort", cancel);
            try {
                await end();
            } finally {
                clients.delete(client);
            }
        }
    }

    return {
        probe: (signal) =>
            session(signal, "probe", async (client) => {
                await client.query("SELECT 1");
            }),
        postgresVersion: (signal) =>
            session(signal, "probe", async (client) => {
                const result = await client.query<{ version: string }>(
                    "SELECT current_setting('server_version') AS version",
                );
                const version = result.rows[0]?.version;
                if (
                    typeof version !== "string" ||
                    !version ||
                    version.length > 80
                )
                    throw new Error("Database version unavailable");

                return version;
            }),
        migrate: (signal, progress) =>
            session(signal, "migration", (client) =>
                migrateDatabase(client, {
                    onProgress: (completed, total) =>
                        progress?.({ phase: "migrations", completed, total }),
                }),
            ),
        quiesceWeb: (signal) =>
            session(signal, "quiescence", async (client) => {
                const tag = env.STASH_WEB_DATABASE_APPLICATION_NAME;
                if (!tag || !/^stash-web-[a-f0-9-]{36}$/.test(tag))
                    throw new Error(
                        "Supervised database identity is unavailable",
                    );
                // Exact supervisor-owned identity only; never terminate the shared app role.
                const deadline = Date.now() + 10_000;
                while (true) {
                    signal.throwIfAborted();
                    const result = await client.query<{
                        pid: number;
                        stopped: boolean;
                    }>(
                        "SELECT pid, pg_terminate_backend(pid) AS stopped FROM pg_stat_activity WHERE datname = current_database() AND application_name = $1 AND pid <> pg_backend_pid()",
                        [tag],
                    );
                    if (result.rows.length === 0) return;
                    if (
                        result.rows.some((row) => row.stopped !== true) ||
                        Date.now() >= deadline
                    )
                        throw new Error(
                            "Web database sessions could not be quiesced",
                        );
                    await delay(25, undefined, { signal });
                }
            }),
        hasAdministrator: (signal) =>
            session(signal, "setup", async (client) => {
                const result = await client.query<{ configured: boolean }>(
                    "SELECT EXISTS (SELECT 1 FROM stash.user_role WHERE role = 'admin') AS configured",
                );
                if (typeof result.rows[0]?.configured !== "boolean")
                    throw new Error("Setup status unavailable");

                return result.rows[0].configured;
            }),
        async close() {
            closed = true;
            await Promise.all([...clients.values()].map(({ end }) => end()));
        },
    };
}
