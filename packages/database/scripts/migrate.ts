import { config } from "dotenv";
import pg from "pg";

import { connectionSettings } from "../connection-settings";
import { migrateDatabase } from "./migrations.mjs";

async function main() {
    config({ path: ".env", quiet: true });
    const settings = connectionSettings({
        ...process.env,
        DATABASE_URL:
            process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,
    });
    const client = new pg.Client({
        connectionString: settings.url,
        ssl:
            typeof settings.options.ssl === "object"
                ? settings.options.ssl
                : false,
        connectionTimeoutMillis: 10_000,
        application_name: "stash-migrate",
    });
    try {
        await client.connect();
        await migrateDatabase(client);
        console.log("Database migrations applied successfully");
    } catch (error) {
        const code =
            error instanceof Error && "code" in error
                ? String(error.code)
                : "migration_failed";
        console.error(
            `Database migration failed (${code}); no migration changes were committed`,
        );
        process.exitCode = 1;
    } finally {
        await client.end();
    }
}
void main();
