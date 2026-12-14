import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { migrateCredentialCipher } from "./credential-cipher-migration.mjs";
import { migrateInstanceConfig } from "./instance-config-migration.mjs";
import { migrateProProductKey } from "./pro-product-key-migration.mjs";

const baselineUrl = new URL("../drizzle/bootstrap/schema.sql", import.meta.url);
const sha512LedgerMigration = "0027-migration-ledger-sha512.sql";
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
    new URL(`../drizzle/bootstrap/${sha512LedgerMigration}`, import.meta.url),
    new URL(
        "../drizzle/bootstrap/0028-pro-backup-tls-outcome.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0029-bill-transfer-matching.sql",
        import.meta.url,
    ),
    new URL("../drizzle/bootstrap/0029-diagnostics.sql", import.meta.url),
    new URL(
        "../drizzle/bootstrap/0030-redbark-transaction-aliases.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0030-transaction-matching-job.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0031-merchant-corrections.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0032-community-merchant-services.sql",
        import.meta.url,
    ),
    new URL("../drizzle/bootstrap/0033-categories.sql", import.meta.url),
    new URL(
        "../drizzle/bootstrap/0034-merchant-contributions-setting.sql",
        import.meta.url,
    ),
    new URL(
        "../drizzle/bootstrap/0035-redbark-corrections.sql",
        import.meta.url,
    ),
    new URL("../drizzle/bootstrap/0036-category-labels.sql", import.meta.url),
];
const legacyLedgerLength = migrations.findIndex((url) =>
    url.pathname.endsWith(`/${sha512LedgerMigration}`),
);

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
        migrations.map(async (url, index) => {
            const name = url.pathname.split("/").at(-1);
            const source = (await readFile(url, "utf8")).replace(/\r\n/g, "\n");
            const companion = companions.get(name);
            const checksumSource = companion
                ? `${source}\n${(await readFile(companion.source, "utf8")).replace(/\r\n/g, "\n")}`
                : source;
            const legacy = index < legacyLedgerLength;
            return {
                name,
                source,
                companion,
                sha512: createHash("sha512")
                    .update(checksumSource)
                    .digest("hex"),
                sha256: legacy
                    ? createHash("sha256").update(checksumSource).digest("hex")
                    : null,
                windowsHash: legacy
                    ? createHash("sha256")
                          .update(checksumSource.replace(/\n/g, "\r\n"))
                          .digest("hex")
                    : null,
            };
        }),
    );

/** Trusted ordered checksums for validating backups; never derived from restored SQL. */
export const migrationManifest = async () =>
    (await migrationSources()).map(({ name, sha512, sha256 }) => ({
        name,
        sha512,
        sha256,
    }));

// Both branches shipped migrations after 0028. Their original filenames and
// checksums are durable identifiers in installed databases and backup archives.
const billMigrations = [
    "0029-bill-transfer-matching.sql",
    "0030-transaction-matching-job.sql",
];
const merchantMigrations = [
    "0029-diagnostics.sql",
    "0030-redbark-transaction-aliases.sql",
    "0031-merchant-corrections.sql",
    "0032-community-merchant-services.sql",
];

/** Return installed entries only for an exact current or pre-merge migration prefix. */
export const migrationPrefix = (installed, names) => {
    if (!names.length || names.length > installed.length) return null;

    // The merged history and both original histories are ordered by full filename
    const matches = (history) =>
        names.every((name, index) => history[index]?.name === name);
    if (matches(installed)) return installed.slice(0, names.length);

    // Limit alternate prefixes to the migrations that existed before the merge
    for (const branch of [billMigrations, merchantMigrations]) {
        const history = installed.filter(
            ({ name }) => name < "0029-" || branch.includes(name),
        );
        if (matches(history)) return history.slice(0, names.length);
    }

    return null;
};

/**
 * Serialize migrations and roll back the entire change on failure.
 * Recovery may build a fresh trusted schema through an exact installed migration;
 * ordinary startup always applies the complete manifest and never downgrades.
 * @param {import("pg").Client} client
 * @param {{ through?: string | readonly string[], onProgress?: (completed: number, total: number) => void }} options
 */
export const migrateDatabase = async (client, options = {}) => {
    const sources = await migrationSources();
    const through = options.through;
    // An archive identifies its entire history because the two branches share version numbers
    const selected = Array.isArray(through)
        ? migrationPrefix(sources, through)
        : through === undefined
          ? sources
          : sources.slice(
                0,
                sources.findIndex(({ name }) => name === through) + 1,
            );
    if (!selected?.length) throw new Error("Unknown migration target");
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
        const ledger = await client.query(`SELECT EXISTS (
            SELECT 1 FROM pg_catalog.pg_attribute
            WHERE attrelid='stash.schema_migration'::regclass
            AND attname='sha512' AND NOT attisdropped
        ) AS sha512`);
        let current = ledger.rows[0].sha512;
        for (const {
            name,
            source,
            companion,
            sha512,
            sha256,
            windowsHash,
        } of selected) {
            const applied = await client.query(
                current
                    ? "SELECT sha512 AS checksum FROM stash.schema_migration WHERE name=$1"
                    : "SELECT sha256 AS checksum FROM stash.schema_migration WHERE name=$1",
                [name],
            );
            if (applied.rows.length) {
                const { checksum } = applied.rows[0];
                // Accept the known CRLF and historical variants only in the old ledger.
                const matches = current
                    ? checksum === sha512
                    : sha256 !== null &&
                      [
                          sha256,
                          windowsHash,
                          ...(historicalChecksums.get(sha256) ?? []),
                      ].includes(checksum);
                if (!matches)
                    throw new Error(`Migration checksum changed: ${name}`);
                if (!current && checksum !== sha256)
                    await client.query(
                        "UPDATE stash.schema_migration SET sha256=$2 WHERE name=$1",
                        [name, sha256],
                    );
                options.onProgress?.(++completed, selected.length);
                continue;
            }
            // The immutable 0033 backfill folded accented labels together. Retain the original
            // references transaction-locally for 0036 when upgrading through both in one pass
            if (
                name === "0033-categories.sql" &&
                selected.some(
                    (entry) => entry.name === "0036-category-labels.sql",
                )
            )
                await client.query(`
                    CREATE TEMP TABLE original_category_labels ON COMMIT DROP AS
                    SELECT "user", 'budget' AS kind, source_key AS id, category FROM stash.budget_assignment
                    UNION ALL SELECT "user", 'rule', id, category FROM stash.transaction_rule
                    UNION ALL SELECT "user", 'annotation', id, category FROM stash.transaction_annotation;
                    CREATE TEMP TABLE original_category_order ON COMMIT DROP AS
                    SELECT "user", category_order FROM stash.budget_editor_state;
                `);

            await client.query(source);
            if (companion) await companion.apply(client);
            if (name === sha512LedgerMigration) {
                // Every earlier row has passed legacy verification in this transaction.
                await client.query(
                    `UPDATE stash.schema_migration AS recorded
                    SET sha512=verified.sha512
                    FROM jsonb_to_recordset($1::jsonb) AS verified(name text, sha512 text)
                    WHERE recorded.name=verified.name`,
                    [
                        JSON.stringify(
                            sources
                                .slice(0, legacyLedgerLength)
                                .map(({ name, sha512 }) => ({ name, sha512 })),
                        ),
                    ],
                );
                await client.query(
                    "ALTER TABLE stash.schema_migration VALIDATE CONSTRAINT schema_migration_sha512_check",
                );
                current = true;
            }
            if (current)
                await client.query(
                    "INSERT INTO stash.schema_migration(name,sha512,sha256) VALUES($1,$2,$3)",
                    [name, sha512, sha256],
                );
            else
                await client.query(
                    "INSERT INTO stash.schema_migration(name,sha256) VALUES($1,$2)",
                    [name, sha256],
                );
            options.onProgress?.(++completed, selected.length);
        }
        await client.query("COMMIT");
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    }
};
