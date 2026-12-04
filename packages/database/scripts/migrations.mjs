import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { migrateCredentialCipher } from "./credential-cipher-migration.mjs";
import { migrateInstanceConfig } from "./instance-config-migration.mjs";
import { migrateProProductKey } from "./pro-product-key-migration.mjs";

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
    new URL(
        "../drizzle/bootstrap/0010-pro-product-key-secret.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0011-logo-contributions.sql",
        import.meta.url,
    ),
    new URL("../drizzle/bootstrap/0012-pro-market-data.sql", import.meta.url),
    new URL(
        "../drizzle/bootstrap/0013-pro-issue-notifications.sql",
        import.meta.url,
    ),
    new URL("../drizzle/bootstrap/0014-recovery-commit.sql", import.meta.url),
    new URL(
        "../drizzle/bootstrap/0015-auth-restore-epoch.sql",
        import.meta.url,
    ),
    new URL("../drizzle/bootstrap/0016-plan-currencies.sql", import.meta.url),
    new URL(
        "../drizzle/bootstrap/0017-pro-property-valuations.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0018-financial-calendar.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0019-redbark-request-gates.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0020-property-valuation-cooldown.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0021-transaction-annotation-budget-owner.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0022-stripe-credential-envelope.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0023-credential-cipher-upgrade.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0024-push-endpoint-sha512.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0025-backup-job-outcomes.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0026-merchant-logo-sha512.sql",
        import.meta.url,
    ),
];

// Each companion is part of its migration's immutable checksum. Keep the
// SQL + newline + canonical helper bytes format used by the original 0003.
const companions = new Map([
    [
        "0003-instance-config.sql",
        {
            source: new URL("./instance-config-migration.mjs", import.meta.url),
            apply: migrateInstanceConfig,
        },
    ],
    [
        "0010-pro-product-key-secret.sql",
        {
            source: new URL("./pro-product-key-migration.mjs", import.meta.url),
            apply: migrateProProductKey,
        },
    ],
    [
        "0023-credential-cipher-upgrade.sql",
        {
            source: new URL(
                "./credential-cipher-migration.mjs",
                import.meta.url,
            ),
            apply: migrateCredentialCipher,
        },
    ],
]);

// c8fb18d inserted three blank lines into the 0003 companion. Accept only
// that verified historical content, and only against its exact current digest.
const historicalChecksums = new Map([
    [
        "f90b4858558a6f2d210ce1306c956b2547ac3a227d2b788fc4038a6119da3cc3",
        [
            "fd46815044100045941afdf210cfa6d564e81d1f1be15f74afe9a38ec0031f89",
            "ce49192708b29b19ff767249ac24ac6068569dc9df37db7499bf92990a47acc9",
        ],
    ],
]);

/** Read installed sources once, preserving the historical companion checksum format. */
const migrationSources = async () =>
    Promise.all(
        migrations.map(async (url) => {
            const name = url.pathname.split("/").at(-1);
            const source = (await readFile(url, "utf8")).replace(/\r\n/g, "\n");
            const companion = companions.get(name);
            const checksumSource = companion
                ? `${source}\n${(await readFile(companion.source, "utf8")).replace(/\r\n/g, "\n")}`
                : source;
            return {
                name,
                source,
                companion,
                sha256: createHash("sha256")
                    .update(checksumSource)
                    .digest("hex"),
                windowsHash: createHash("sha256")
                    .update(checksumSource.replace(/\n/g, "\r\n"))
                    .digest("hex"),
            };
        }),
    );

/** Trusted ordered checksums for validating backups; never derived from restored SQL. */
export const migrationManifest = async () =>
    (await migrationSources()).map(({ name, sha256 }) => ({ name, sha256 }));

/**
 * Serialize migrations and roll back the entire change on failure.
 * Recovery may build a fresh trusted schema through an exact installed migration;
 * ordinary startup always applies the complete manifest and never downgrades.
 * @param {import("pg").Client} client
 * @param {{ through?: string, onProgress?: (completed: number, total: number) => void }} options
 */
export const migrateDatabase = async (client, options = {}) => {
    const sources = await migrationSources();
    const through = options.through;
    const end =
        through === undefined
            ? sources.length - 1
            : sources.findIndex(({ name }) => name === through);
    if (end < 0) throw new Error("Unknown migration target");
    const selected = sources.slice(0, end + 1);
    let completed = 0;
    options.onProgress?.(completed, selected.length);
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
        if (through !== undefined) {
            const newer = await client.query(
                "SELECT 1 FROM stash.schema_migration WHERE NOT (name = ANY($1::text[])) LIMIT 1",
                [selected.map(({ name }) => name)],
            );
            if (newer.rowCount)
                throw new Error("Database is beyond the requested migration");
        }
        for (const {
            name,
            source,
            companion,
            sha256: hash,
            windowsHash,
        } of selected) {
            const applied = await client.query(
                "SELECT sha256 FROM stash.schema_migration WHERE name=$1",
                [name],
            );
            if (applied.rows.length) {
                // Windows checkouts may have recorded CRLF before canonical hashing.
                if (
                    ![
                        hash,
                        windowsHash,
                        ...(historicalChecksums.get(hash) ?? []),
                    ].includes(applied.rows[0].sha256)
                )
                    throw new Error(`Migration checksum changed: ${name}`);
                if (applied.rows[0].sha256 !== hash)
                    await client.query(
                        "UPDATE stash.schema_migration SET sha256=$2 WHERE name=$1",
                        [name, hash],
                    );
                options.onProgress?.(++completed, selected.length);
                continue;
            }
            await client.query(source);
            if (companion) await companion.apply(client);
            await client.query(
                "INSERT INTO stash.schema_migration(name,sha256) VALUES($1,$2)",
                [name, hash],
            );
            options.onProgress?.(++completed, selected.length);
        }
        await client.query("COMMIT");
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    }
};
