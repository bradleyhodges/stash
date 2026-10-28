import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { closeDatabase } from "@repo/database/transaction";
import pg from "pg";

import { readConfig } from "../../src/config.js";
import { createDatabaseDependencies } from "../../src/database.js";
import { buildServer } from "../../src/server.js";
import {
    isSetupAvailable,
    provisionInstance,
} from "../../src/setup/provision.js";
import { validateSetupRedbark } from "../../src/setup/redbark.js";
import { setupRoutes } from "../../src/setup/routes.js";
import { createSetupService } from "../../src/setup/service.js";
import { redbarkAccount, setupInput } from "./fixtures.js";

test(
    "first-run provisioning rolls back configuration failures and creates exactly one encrypted administrator atomically",
    {
        timeout: 60_000,
    },
    async () => {
        const originalURL = process.env.DATABASE_URL,
            originalKey = process.env.STASH_ENCRYPTION_KEY;
        assert.ok(originalURL);
        const administrator = new pg.Client({ connectionString: originalURL });
        await administrator.connect();
        const name = `stash_setup_${randomBytes(8).toString("hex")}`;
        const url = new URL(originalURL);
        url.pathname = `/${name}`;
        await administrator.query(`CREATE DATABASE "${name}"`);
        process.env.DATABASE_URL = url.href;
        process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
        const dependencies = createDatabaseDependencies({
            ...process.env,
            MIGRATION_DATABASE_URL: url.href,
        });
        const database = new pg.Client({ connectionString: url.href });
        let app: Awaited<ReturnType<typeof buildServer>> | undefined;
        try {
            await database.connect();
            const signal = new AbortController().signal;
            await dependencies.migrate(signal);
            assert.equal(await isSetupAvailable(), true);
            process.env.STASH_IS_NOTIFY_EMAIL_PROVIDER_ENABLED = "true";
            await assert.rejects(provisionInstance(setupInput, signal));
            delete process.env.STASH_IS_NOTIFY_EMAIL_PROVIDER_ENABLED;
            assert.equal(
                (
                    await database.query(
                        'select count(*)::int as count from stash."user"',
                    )
                ).rows[0].count,
                0,
            );
            assert.equal(
                (
                    await database.query(
                        "select version from stash.instance_config",
                    )
                ).rows[0].version,
                0,
            );
            const outcomes = await Promise.allSettled([
                provisionInstance(setupInput, signal),
                provisionInstance(
                    {
                        ...setupInput,
                        username: "another-admin",
                        email: "another@example.invalid",
                    },
                    signal,
                ),
            ]);
            assert.equal(
                outcomes.filter((result) => result.status === "fulfilled")
                    .length,
                1,
            );
            const { rows } = await database.query(
                'select u.*,r.role from stash."user" u join stash.user_role r on r."user"=u.id',
            );
            assert.equal(rows.length, 1);
            assert.equal(rows[0].role, "admin");
            assert.equal(rows[0].name, setupInput.name);
            assert.equal(rows[0].year_of_birth, String(setupInput.yearOfBirth));
            assert.equal(rows[0].redbark_api_key, null);
            const { verifyPassword } = await import("@repo/auth/crypto");
            assert.equal(
                await verifyPassword(setupInput.password, rows[0].password),
                true,
            );
            const config = (
                await database.query("select * from stash.instance_config")
            ).rows[0];
            assert.equal(config.is_setup_complete, true);
            assert.equal(config.country, "AU");
            assert.equal(config.region, "WA");
            assert.match(config.redbark_api_key, /^v1\./);
            assert.equal(config.stash_pro_product_key, null);
            const { getInstanceConfig } =
                await import("@repo/database/instance-config");
            assert.equal(
                (await getInstanceConfig()).redbark_api_key,
                setupInput.redbarkApiKey,
            );
            assert.equal(await isSetupAvailable(), false);
            await database.query("delete from stash.user_role");
            await database.query(
                "update stash.instance_config set is_setup_complete=false",
            );
            assert.equal(
                await isSetupAvailable(),
                false,
                "existing users must never be taken over after a role or legacy flag change",
            );
            await assert.rejects(provisionInstance(setupInput, signal));
            // Start a second first-run scenario inside this disposable database only.
            await database.query('delete from stash."user"');
            app = await buildServer({
                config: readConfig({}),
                dependencies,
                logger: false,
                setup: setupRoutes({
                    secret: () => "setup-native-integration-secret-at-least-32",
                    service: createSetupService({
                        pro: {
                            activate: async () => {
                                throw new Error(
                                    "private-activation-provider-details",
                                );
                            },
                        },
                        validateRedbark: (value, requestSignal) =>
                            validateSetupRedbark(
                                value,
                                requestSignal,
                                async () => {
                                    await delay(40);

                                    return Response.json(redbarkAccount);
                                },
                            ),
                    }),
                }),
            });
            app.lifecycle.start();
            await app.lifecycle.waitForAttempt();
            const origin = await app.server.listen({
                host: "127.0.0.1",
                port: 0,
            });
            const status = await fetch(`${origin}/_core/setup/status`);
            const initial = (await status.json()) as {
                configured: boolean;
                csrfToken: string;
            };
            assert.equal(initial.configured, false);
            const headers = {
                origin,
                "content-type": "application/json",
                cookie: status.headers.get("set-cookie")?.split(";")[0] ?? "",
                "x-stash-setup-token": initial.csrfToken,
            };
            const created = await fetch(`${origin}/_core/setup/provision`, {
                method: "POST",
                headers,
                body: JSON.stringify({
                    ...setupInput,
                    servicesMode: "stash-pro",
                    stashProProductKey: "AAAAA-BBBBB-CCCCC-DDDDD-EEEEE",
                }),
            });
            assert.equal(created.status, 201);
            assert.deepEqual(await created.json(), {
                created: true,
                pro: "needs_attention",
            });
            assert.equal(
                (await getInstanceConfig()).redbark_api_key,
                `rbk_live_${setupInput.redbarkApiKey}`,
            );
            const final = await fetch(`${origin}/_core/setup/status`);
            assert.deepEqual(await final.json(), { configured: true });
            assert.equal(
                (
                    await database.query(
                        'select count(*)::int as count from stash."user"',
                    )
                ).rows[0].count,
                1,
            );
        } finally {
            delete process.env.STASH_IS_NOTIFY_EMAIL_PROVIDER_ENABLED;
            await app?.server.close();
            await closeDatabase();
            await dependencies.close();
            await database.end();
            if (originalURL === undefined) delete process.env.DATABASE_URL;
            else process.env.DATABASE_URL = originalURL;
            if (originalKey === undefined)
                delete process.env.STASH_ENCRYPTION_KEY;
            else process.env.STASH_ENCRYPTION_KEY = originalKey;
            await administrator.query(`DROP DATABASE "${name}" WITH (FORCE)`);
            await administrator.end();
        }
    },
);
