import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import pg from "pg";

import {
    migrateDatabase,
    migrationManifest,
} from "../../dist/database/scripts/migrations.mjs";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
    await client.connect();
    await migrateDatabase(client);
    const require = createRequire(
        new URL("../../dist/database/scripts/migrations.mjs", import.meta.url),
    );
    const { decrypt } = await import(
        pathToFileURL(require.resolve("@repo/crypto")).href
    );
    const {
        rows: [row],
    } = await client.query(
        "SELECT stash_api_key, notify_email_resend_api_key FROM stash.instance_config",
    );
    for (const [column, plaintext] of [
        ["stash_api_key", "synthetic-saved-key"],
        ["notify_email_resend_api_key", "synthetic-legacy-key"],
    ]) {
        assert.match(row[column], /^v1\./);
        assert.deepEqual(JSON.parse(decrypt(row[column])), {
            purpose: `instance-config:${column}`,
            value: plaintext,
        });
    }
    await migrateDatabase(client);
    assert.deepEqual(
        (
            await client.query(
                "SELECT stash_api_key, notify_email_resend_api_key FROM stash.instance_config",
            )
        ).rows[0],
        row,
    );
    assert.equal(
        (
            await client.query(
                "SELECT count(*)::int AS count FROM stash.schema_migration",
            )
        ).rows[0].count,
        (await migrationManifest()).length,
    );
    // Reproduce a plaintext product key written by the old classification after 0003 ran.
    await client.query(
        "DELETE FROM stash.schema_migration WHERE name='0010-pro-product-key-secret.sql'",
    );
    await client.query(
        "UPDATE stash.instance_config SET stash_pro_product_key=$1",
        ["AAAAA-BBBBB-CCCCC-DDDDD-EEEEE"],
    );
    await migrateDatabase(client);
    const sealed = (
        await client.query(
            "SELECT stash_pro_product_key FROM stash.instance_config",
        )
    ).rows[0].stash_pro_product_key;
    assert.match(sealed, /^v1\./);
    assert.deepEqual(JSON.parse(decrypt(sealed)), {
        purpose: "instance-config:stash_pro_product_key",
        value: "AAAAA-BBBBB-CCCCC-DDDDD-EEEEE",
    });
    await migrateDatabase(client);
    assert.equal(
        (
            await client.query(
                "SELECT stash_pro_product_key FROM stash.instance_config",
            )
        ).rows[0].stash_pro_product_key,
        sealed,
    );
} finally {
    await client.end();
}
