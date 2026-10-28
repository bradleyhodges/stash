import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { migrateInstanceConfig } from "./instance-config-migration.mjs";

const baselineUrl = new URL("../drizzle/bootstrap/schema.sql", import.meta.url);
const migrations = [
    new URL("../drizzle/bootstrap/0001-local-postgres.sql", import.meta.url),
    new URL("../drizzle/bootstrap/0002-instance-defaults.sql", import.meta.url),
    new URL("../drizzle/bootstrap/0003-instance-config.sql", import.meta.url),
    new URL(
        "../drizzle/bootstrap/0004-integration-enablement.sql",
        import.meta.url,
    ),
    new URL("../drizzle/bootstrap/0005-display-formats.sql", import.meta.url),
    new URL("../drizzle/bootstrap/0006-holiday-location.sql", import.meta.url),
    new URL(
        "../drizzle/bootstrap/0007-recurrence-exceptions.sql",
        import.meta.url,
    ),
    new URL("../drizzle/bootstrap/0008-whats-new.sql", import.meta.url),
    new URL("../drizzle/bootstrap/0009-internal-jobs.sql", import.meta.url),
];

/** Serialize deployment migrations and roll back the entire change on failure. */
export async function migrateDatabase(client) {
    await client.query("BEGIN");
    try {
        await client.query("SET LOCAL lock_timeout = '10s'");
        await client.query("SET LOCAL statement_timeout = '120s'");
        await client.query("SELECT pg_advisory_xact_lock(782341, 1)");
        const { rows } = await client.query(
            "SELECT to_regclass('stash.user') IS NOT NULL AS existing",
        );
        if (!rows[0].existing) {
            const schema = await client.query(
                "SELECT to_regnamespace('stash') IS NOT NULL AS existing",
            );
            if (schema.rows[0].existing)
                throw new Error(
                    "The stash schema is incomplete; restore it before migrating",
                );
            await client.query(await readFile(baselineUrl, "utf8"));
            await client.query("SET LOCAL statement_timeout = '120s'");
            await client.query("SET LOCAL lock_timeout = '10s'");
        }
        await client.query(`CREATE TABLE IF NOT EXISTS stash.schema_migration (
            name text PRIMARY KEY, sha256 text NOT NULL,
            applied_at timestamptz NOT NULL DEFAULT now()
        )`);
        for (const url of migrations) {
            const name = url.pathname.split("/").at(-1);
            const source = (await readFile(url, "utf8")).replace(/\r\n/g, "\n");
            const checksumSource =
                name === "0003-instance-config.sql"
                    ? `${source}\n${(await readFile(new URL("./instance-config-migration.mjs", import.meta.url), "utf8")).replace(/\r\n/g, "\n")}`
                    : source;
            const hash = createHash("sha256")
                .update(checksumSource)
                .digest("hex");
            const applied = await client.query(
                "SELECT sha256 FROM stash.schema_migration WHERE name=$1",
                [name],
            );
            if (applied.rows.length) {
                // Windows checkouts may have recorded CRLF before canonical hashing.
                const windowsHash = createHash("sha256")
                    .update(checksumSource.replace(/\n/g, "\r\n"))
                    .digest("hex");
                if (![hash, windowsHash].includes(applied.rows[0].sha256))
                    throw new Error(`Migration checksum changed: ${name}`);
                if (applied.rows[0].sha256 !== hash)
                    await client.query(
                        "UPDATE stash.schema_migration SET sha256=$2 WHERE name=$1",
                        [name, hash],
                    );
                continue;
            }
            await client.query(source);
            if (name === "0003-instance-config.sql") {
                await migrateInstanceConfig(client);
            }
            await client.query(
                "INSERT INTO stash.schema_migration(name,sha256) VALUES($1,$2)",
                [name, hash],
            );
        }
        await client.query("COMMIT");
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    }
}
