import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

import pg from "pg";

import {
    configEnvironmentName,
    instanceConfigKeys,
    secretConfigKeys,
} from "../instance-config/schema";
import { migrateDatabase } from "../scripts/migrations.mjs";

process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
for (const key of instanceConfigKeys)
    delete process.env[configEnvironmentName(key)];

test("instance configuration protects credentials and serializes administrator changes", async (context) => {
    assert.ok(
        process.env.DATABASE_URL,
        "DATABASE_URL is required for isolated integration database",
    );
    const originalUrl = process.env.DATABASE_URL;
    const admin = new pg.Client({ connectionString: originalUrl });
    const name = `stash_config_test_${randomBytes(8).toString("hex")}`;
    let database: pg.Client | undefined;
    const { closeDatabase, transactionClient } = await import("../transaction");
    await admin.connect();
    try {
        await admin.query(`CREATE DATABASE "${name}"`);
        const url = new URL(originalUrl);
        url.pathname = `/${name}`;
        process.env.DATABASE_URL = url.toString();
        database = new pg.Client({ connectionString: url.toString() });
        await database.connect();
        await migrateDatabase(database);
        await database.query(`INSERT INTO stash."user"(id,username,email,password) VALUES
            ('config-admin','config-admin','admin@example.invalid','not-a-real-password'),
            ('config-user','config-user','user@example.invalid','not-a-real-password')`);
        await database.query(
            `INSERT INTO stash.user_role("user",role) VALUES('config-admin','admin')`,
        );
        const {
            getInstanceConfig,
            getStoredInstanceConfig,
            readDiagnosticSettings,
            readInstanceConfig,
            readMerchantContributionsEnabled,
            saveInstanceConfig,
            invalidateInstanceConfig,
            InstanceConfigError,
        } = await import("../instance-config");
        const sql = transactionClient();
        const hasStatus = (status: number) => (error: unknown) =>
            error instanceof InstanceConfigError && error.status === status;
        const secret = "redbark-fixture-do-not-expose";

        await context.test(
            "nullable database fields resolve to documented defaults",
            async () => {
                const config = await getInstanceConfig();
                assert.equal(config.timezone, "Australia/Perth");
                assert.equal(config.instance_name, "Stash");
                assert.equal(config.digest_hour, 18);
                assert.equal(config.redbark_api_key, "");
                assert.equal(
                    (await readInstanceConfig("config-admin")).version,
                    0,
                );
            },
        );

        await context.test(
            "nonadministrators cannot read or change instance settings",
            async () => {
                await assert.rejects(
                    readInstanceConfig("config-user"),
                    hasStatus(403),
                );
                await assert.rejects(
                    saveInstanceConfig("config-user", {
                        version: 0,
                        values: { instance_name: "Denied" },
                    }),
                    hasStatus(403),
                );
                assert.equal((await getStoredInstanceConfig()).version, 0);
                assert.equal(
                    (
                        await sql`select count(*)::int count from stash.application_audit`
                    )[0].count,
                    0,
                );
            },
        );

        await context.test(
            "administrator writes are encrypted and public reads contain presence only",
            async () => {
                await saveInstanceConfig("config-admin", {
                    version: 0,
                    values: {
                        instance_name: "Saved instance",
                        redbark_api_key: secret,
                        stash_pro_product_key: "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
                    },
                });
                const stored = await getStoredInstanceConfig();
                assert.equal(stored.version, 1);
                assert.equal(stored.values.redbark_api_key, secret);
                assert.equal(
                    stored.values.stash_pro_product_key,
                    "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
                );
                const [raw] =
                    await sql`select redbark_api_key,stash_pro_product_key from stash.instance_config`;
                assert.match(raw.stash_pro_product_key, /^v2\./);
                const { decrypt } = await import("@repo/crypto");
                assert.deepEqual(
                    JSON.parse(decrypt(raw.stash_pro_product_key)),
                    {
                        purpose: "instance-config:stash_pro_product_key",
                        value: "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
                    },
                );
                assert.match(raw.redbark_api_key, /^v2\./);
                assert.notEqual(raw.redbark_api_key, secret);
                const publicState = await readInstanceConfig("config-admin");
                for (const key of secretConfigKeys)
                    assert.equal(key in publicState.values, false);
                assert.equal(
                    JSON.stringify(publicState).includes(secret),
                    false,
                );
                assert.ok(
                    !JSON.stringify(publicState).includes(
                        raw.stash_pro_product_key,
                    ),
                );
                assert.ok(
                    !JSON.stringify(publicState).includes(
                        "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
                    ),
                );
                assert.deepEqual(publicState.secrets.redbark_api_key, {
                    configured: true,
                    saved: true,
                });
                assert.equal(
                    (await getInstanceConfig()).instance_name,
                    "Saved instance",
                );
            },
        );

        await context.test(
            "stale writes fail without changing the row or audit trail",
            async () => {
                await assert.rejects(
                    saveInstanceConfig("config-admin", {
                        version: 0,
                        values: { instance_name: "Stale" },
                    }),
                    hasStatus(409),
                );
                assert.equal(
                    (await getStoredInstanceConfig()).values.instance_name,
                    "Saved instance",
                );
                assert.equal(
                    (
                        await sql`select count(*)::int count from stash.application_audit`
                    )[0].count,
                    1,
                );
            },
        );

        await context.test(
            "concurrent edits at the same version allow exactly one writer",
            async () => {
                const attempts = await Promise.allSettled([
                    saveInstanceConfig("config-admin", {
                        version: 1,
                        values: { instance_name: "Concurrent A" },
                    }),
                    saveInstanceConfig("config-admin", {
                        version: 1,
                        values: { instance_name: "Concurrent B" },
                    }),
                ]);
                assert.equal(
                    attempts.filter((result) => result.status === "fulfilled")
                        .length,
                    1,
                );
                const rejected = attempts.find(
                    (result) => result.status === "rejected",
                );
                assert.ok(
                    rejected?.status === "rejected" &&
                        hasStatus(409)(rejected.reason),
                );
                assert.equal((await getStoredInstanceConfig()).version, 2);
                assert.equal(
                    (
                        await sql`select count(*)::int count from stash.application_audit`
                    )[0].count,
                    2,
                );
            },
        );

        await context.test(
            "environment overrides apply immediately, preserve false and zero, and lock fields",
            async () => {
                const overrides = {
                    STASH_INSTANCE_NAME: "Deployment instance",
                    STASH_REDBARK_API_KEY: "deployment-fixture-secret",
                    STASH_STASH_PRO_PRODUCT_KEY: "",
                    STASH_IS_VERSION_CHECK_ENABLED: "false",
                    STASH_DIGEST_HOUR: "0",
                };
                Object.assign(process.env, overrides);
                try {
                    const config = await getInstanceConfig();
                    assert.equal(config.instance_name, "Deployment instance");
                    assert.equal(
                        config.redbark_api_key,
                        overrides.STASH_REDBARK_API_KEY,
                    );
                    assert.equal(config.is_version_check_enabled, false);
                    assert.equal(config.stash_pro_product_key, "");
                    assert.equal(
                        (await getStoredInstanceConfig()).values
                            .stash_pro_product_key,
                        "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
                    );
                    assert.equal(config.digest_hour, 0);
                    assert.equal(
                        (await getStoredInstanceConfig()).values
                            .redbark_api_key,
                        secret,
                    );
                    const publicState =
                        await readInstanceConfig("config-admin");
                    assert.equal(publicState.overrides.instance_name, true);
                    assert.equal(publicState.overrides.redbark_api_key, true);
                    assert.deepEqual(
                        publicState.secrets.stash_pro_product_key,
                        { configured: false, saved: true },
                    );
                    await assert.rejects(
                        saveInstanceConfig("config-admin", {
                            version: 2,
                            values: { stash_pro_product_key: "replacement" },
                        }),
                        hasStatus(409),
                    );
                    assert.equal(
                        JSON.stringify(publicState).includes(
                            overrides.STASH_REDBARK_API_KEY,
                        ),
                        false,
                    );
                    await assert.rejects(
                        saveInstanceConfig("config-admin", {
                            version: 2,
                            values: {
                                instance_name: "Cannot override deployment",
                            },
                        }),
                        hasStatus(409),
                    );
                    process.env.STASH_DIGEST_HOUR = "invalid";
                    await assert.rejects(getInstanceConfig(), hasStatus(503));
                } finally {
                    for (const key of Object.keys(overrides))
                        delete process.env[key];
                }
                assert.equal((await getStoredInstanceConfig()).version, 2);
            },
        );

        await context.test(
            "moving encrypted secrets to another field or storing plaintext is rejected",
            async () => {
                const [{ stash_pro_product_key: productKey }] =
                    await sql`select stash_pro_product_key from stash.instance_config`;
                try {
                    await sql`update stash.instance_config set openai_api_key=redbark_api_key`;
                    invalidateInstanceConfig();
                    await assert.rejects(getInstanceConfig(), hasStatus(503));
                    await assert.rejects(
                        readInstanceConfig("config-admin"),
                        hasStatus(503),
                    );
                    await sql`update stash.instance_config set openai_api_key='plaintext-fixture'`;
                    await assert.rejects(
                        getStoredInstanceConfig(),
                        hasStatus(503),
                    );
                    await sql`update stash.instance_config set openai_api_key=null,stash_pro_product_key=redbark_api_key`;
                    await assert.rejects(
                        getStoredInstanceConfig(),
                        hasStatus(503),
                    );
                    await sql`update stash.instance_config set stash_pro_product_key='unmigrated-private-key'`;
                    process.env.STASH_STASH_PRO_PRODUCT_KEY = "";
                    await assert.rejects(
                        readInstanceConfig("config-admin"),
                        (error: unknown) => {
                            assert.ok(error instanceof InstanceConfigError);
                            assert.equal(error.status, 503);
                            assert.equal(
                                error.message,
                                "Saved stash_pro_product_key could not be decrypted. Check STASH_ENCRYPTION_KEY",
                            );

                            return true;
                        },
                    );
                } finally {
                    delete process.env.STASH_STASH_PRO_PRODUCT_KEY;
                    await sql`update stash.instance_config set openai_api_key=null,stash_pro_product_key=${productKey}`;
                    invalidateInstanceConfig();
                }
            },
        );

        await context.test(
            "clearing a secret removes the persisted value and records a safe audit",
            async () => {
                await saveInstanceConfig("config-admin", {
                    version: 2,
                    values: { redbark_api_key: "", stash_pro_product_key: "" },
                });
                assert.equal(
                    (
                        await sql`select redbark_api_key from stash.instance_config`
                    )[0].redbark_api_key,
                    null,
                );
                const publicState = await readInstanceConfig("config-admin");
                assert.deepEqual(publicState.secrets.redbark_api_key, {
                    configured: false,
                    saved: false,
                });
                assert.equal(publicState.version, 3);
                assert.deepEqual(publicState.secrets.stash_pro_product_key, {
                    configured: false,
                    saved: false,
                });
                assert.equal(
                    (
                        await sql`select stash_pro_product_key from stash.instance_config`
                    )[0].stash_pro_product_key,
                    null,
                );
                const audits =
                    await sql`select actor,action,target from stash.application_audit`;
                assert.equal(audits.length, 3);
                assert.ok(
                    audits.every(
                        (entry) =>
                            entry.actor === "config-admin" &&
                            entry.action === "settings" &&
                            entry.target === null,
                    ),
                );
                assert.equal(JSON.stringify(audits).includes(secret), false);
            },
        );
        await context.test(
            "holiday locations persist atomically and reject mismatched regions",
            async () => {
                const before = await readInstanceConfig("config-admin");
                await assert.rejects(
                    saveInstanceConfig("config-user", {
                        version: before.version,
                        values: { country: "AU", region: "WA" },
                    }),
                    hasStatus(403),
                );
                await assert.rejects(
                    saveInstanceConfig("config-admin", {
                        version: before.version,
                        values: { country: "AU", region: "CA" },
                    }),
                    hasStatus(400),
                );
                await saveInstanceConfig("config-admin", {
                    version: before.version,
                    values: { country: "AU", region: "WA" },
                });
                const after = await readInstanceConfig("config-admin");
                assert.equal(after.values.country, "AU");
                assert.equal(after.values.region, "WA");
                assert.equal(after.version, before.version + 1);
                await assert.rejects(
                    saveInstanceConfig("config-admin", {
                        version: after.version,
                        values: { country: "GB" },
                    }),
                    hasStatus(400),
                );
                assert.equal((await getInstanceConfig()).country, "AU");
            },
        );
        await context.test(
            "merchant sharing follows administrator edits and explicit deployment overrides",
            async () => {
                const initial = await readInstanceConfig("config-admin");
                assert.equal(
                    initial.values.merchant_contributions_enabled,
                    true,
                );
                assert.equal(
                    initial.overrides.merchant_contributions_enabled,
                    false,
                );
                const disable = {
                    version: initial.version,
                    values: { merchant_contributions_enabled: false },
                };
                await assert.rejects(
                    saveInstanceConfig("config-user", disable),
                    hasStatus(403),
                );
                await saveInstanceConfig("config-admin", disable);
                assert.equal(await readMerchantContributionsEnabled(), false);
                const saved = await readInstanceConfig("config-admin");
                assert.equal(
                    saved.values.merchant_contributions_enabled,
                    false,
                );
                assert.equal(
                    saved.values.is_logo_contribution_enabled,
                    initial.values.is_logo_contribution_enabled,
                );

                // An explicit deployment value locks the switch without overwriting the saved choice
                const key = configEnvironmentName(
                    "merchant_contributions_enabled",
                );
                assert.equal(key, "STASH_MERCHANT_CONTRIBUTIONS_ENABLED");
                process.env[key] = "true";
                try {
                    const managed = await readInstanceConfig("config-admin");
                    assert.equal(
                        managed.values.merchant_contributions_enabled,
                        true,
                    );
                    assert.equal(
                        managed.overrides.merchant_contributions_enabled,
                        true,
                    );
                    assert.equal(
                        await readMerchantContributionsEnabled(),
                        true,
                    );
                    await assert.rejects(
                        saveInstanceConfig("config-admin", {
                            ...disable,
                            version: saved.version,
                        }),
                        hasStatus(409),
                    );
                } finally {
                    delete process.env[key];
                }
                assert.equal(await readMerchantContributionsEnabled(), false);

                // Simulate another process changing the setting after the worker has cached it
                assert.equal(
                    (await getInstanceConfig()).merchant_contributions_enabled,
                    false,
                );
                await sql`update stash.instance_config set merchant_contributions_enabled=true`;
                assert.equal(await readMerchantContributionsEnabled(), true);
                assert.equal(
                    await readMerchantContributionsEnabled({ [key]: "false" }),
                    false,
                );
                await assert.rejects(
                    readMerchantContributionsEnabled({ [key]: "maybe" }),
                    hasStatus(503),
                );
            },
        );
        await context.test(
            "diagnostic delivery bypasses cached preferences after a remote opt-out",
            async () => {
                assert.equal(
                    (await getInstanceConfig()).is_anonymous_telemetry_enabled,
                    true,
                );

                // Simulate a commit by the web process while core still holds an older snapshot
                await database?.query(
                    "update stash.instance_config set is_anonymous_telemetry_enabled=false",
                );
                assert.deepEqual(await readDiagnosticSettings(), {
                    is_automatic_issue_reporting_enabled: true,
                    is_anonymous_telemetry_enabled: false,
                });
            },
        );
        await context.test(
            "diagnostic reads apply only strict reporting overrides when the saved resolver is disabled",
            async () => {
                // Empty DNS overrides are valid because the saved instance uses the system resolver
                await sql`update stash.instance_config set is_network_use_custom_dns_resolver=false`;
                const overrides = {
                    STASH_NETWORK_CUSTOM_DNS_RESOLVER_IPV4_PRIMARY: "",
                    STASH_NETWORK_CUSTOM_DNS_RESOLVER_IPV4_SECONDARY: "",
                    STASH_NETWORK_CUSTOM_DNS_RESOLVER_IPV6_PRIMARY: "",
                    STASH_NETWORK_CUSTOM_DNS_RESOLVER_IPV6_SECONDARY: "",
                    STASH_IS_AUTOMATIC_ISSUE_REPORTING_ENABLED: "false",
                    STASH_IS_ANONYMOUS_TELEMETRY_ENABLED: "true",
                };
                Object.assign(process.env, overrides);

                try {
                    const { values } = await readInstanceConfig("config-admin");
                    assert.equal(
                        values.is_network_use_custom_dns_resolver,
                        false,
                    );
                    assert.deepEqual(await readDiagnosticSettings(), {
                        is_automatic_issue_reporting_enabled: false,
                        is_anonymous_telemetry_enabled: true,
                    });

                    // An ambiguous switch must never grant permission to send
                    process.env.STASH_IS_ANONYMOUS_TELEMETRY_ENABLED = "yes";
                    await assert.rejects(
                        readDiagnosticSettings(),
                        hasStatus(503),
                    );
                } finally {
                    for (const name of Object.keys(overrides))
                        delete process.env[name];
                }
            },
        );

        await context.test(
            "the reporting deadline cancels a blocked policy query and later reads can recover",
            async () => {
                // Simulate a migration holding the settings table while diagnostics starts up
                await sql.begin(async (connection) => {
                    await connection`lock table stash.instance_config in access exclusive mode`;
                    await assert.rejects(
                        readDiagnosticSettings(AbortSignal.timeout(100)),
                        { code: "57014" },
                    );
                });

                // The cancelled operation must not poison the shared connection pool
                assert.equal(
                    (await readDiagnosticSettings())
                        .is_automatic_issue_reporting_enabled,
                    true,
                );
            },
        );
    } finally {
        await closeDatabase();
        await database?.end();
        process.env.DATABASE_URL = originalUrl;
        await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
