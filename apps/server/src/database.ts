import { connectionSettings } from "@repo/database/connection-settings";
import { migrateDatabase } from "@repo/database/scripts/migrations.mjs";
import pg from "pg";
import type { Environment } from "./config.js";
import { DatabaseBusyError } from "./diagnostics.js";
import type { RuntimeDependencies } from "./lifecycle.js";

/** Dedicated, cancellable sessions keep migration ownership separate from public reads. */
export function createDatabaseDependencies(
    env: Environment = process.env,
): RuntimeDependencies {
    const clients = new Map<
        pg.Client,
        { end: () => Promise<void>; control: boolean }
    >();
    let closed = false;
    async function session<T>(
        signal: AbortSignal,
        purpose: "probe" | "migration" | "setup",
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
        migrate: (signal) => session(signal, "migration", migrateDatabase),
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
