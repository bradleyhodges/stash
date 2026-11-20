import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { promisify } from "node:util";
import type { AssetInput, WealthCommand } from "@repo/shared/wealth/types";
import pg from "pg";
import { migrateDatabase } from "../scripts/migrations.mjs";
import { createDatabaseClient } from "../server";
import { closeDatabase } from "../transaction";
import { PropertyAutomationAuthorizationError } from "../wealth/property-automation";
import { readPortfolio } from "../wealth/read";
import { writeWealth } from "../wealth/write";

/** Exercise real transactions in a disposable database, never in user-owned tables. */
test("property automation authorisation, leases, races, schedules, provenance and decimal FX", {
    timeout: 90000,
}, async () => {
    const originalURL = process.env.DATABASE_URL;
    assert.ok(originalURL);
    const admin = new pg.Client({ connectionString: originalURL });
    await admin.connect();
    const name = `stash_property_${randomBytes(8).toString("hex")}`;
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(originalURL);
    url.pathname = `/${name}`;
    process.env.DATABASE_URL = url.href;
    process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    process.env.STASH_INTEGRATION_ENCRYPTION_KEY =
        randomBytes(32).toString("base64");
    const db = new pg.Client({ connectionString: url.href });
    try {
        await db.connect();
        await migrateDatabase(db, { through: "0016-plan-currencies.sql" });
        await db.query(
            `insert into stash."user"(id,email,username) values ('legacy-property-owner','legacy-property@example.invalid','legacy-property-owner')`,
        );
        await db.query(
            `insert into stash.property("user",name,purchase_value,current_value,valuation_date,au_realestate_property_id,is_manage_value) values ('legacy-property-owner','Legacy Home',100,100,'2027-12-01','legacy-reference',true)`,
        );
        await migrateDatabase(db, {
            through: "0019-redbark-request-gates.sql",
        });
        await db.query(`update stash.property set valuation_last_error_code='rate_limited',
            valuation_next_check_at=now()+interval '1 hour' where "user"='legacy-property-owner'`);
        await migrateDatabase(db);
        await migrateDatabase(db);
        const inheritedCooldown =
            await db.query(`select retry_at=valuation_next_check_at as preserved
            from stash.property_valuation_cooldown, stash.property where "user"='legacy-property-owner'`);
        assert.deepEqual(inheritedCooldown.rows, [{ preserved: true }]);

        // Start the remaining lease scenarios on their controlled clock after proving the upgrade path.
        await db.query("truncate table stash.property_valuation_cooldown");
        const legacy = (
            await db.query(
                `select country_code,automatic_valuation,is_manage_value,au_realestate_property_id,valuation_manual_date::text from stash.property where "user"='legacy-property-owner'`,
            )
        ).rows[0];
        assert.equal(legacy.country_code, null);
        assert.equal(legacy.automatic_valuation, false);
        assert.equal(legacy.is_manage_value, true);
        assert.equal(legacy.au_realestate_property_id, "legacy-reference");
        assert.equal(legacy.valuation_manual_date, "2027-12-01");
        await db.query(
            `insert into stash."user"(id,email,username) values ('property-owner','property@example.invalid','property-owner'),('other-owner','other@example.invalid','other-owner')`,
        );
        const asset: AssetInput = {
            kind: "property",
            name: "Home",
            currency: "AUD",
            purchaseValue: 100,
            currentValue: 100,
            valuationDate: null,
            isPrimaryResidence: true,
            property: {
                countryCode: "AU",
                automaticValuation: true,
                realestatePropertyId: "address-AU-123",
                addressLine1: "1 Test Street",
            },
        };
        const create = (value = asset, allowPropertyAutomation = false) =>
            writeWealth(
                "property-owner",
                {
                    requestId: randomUUID(),
                    action: "asset.create",
                    asset: value,
                    finance: { mode: "outright" },
                },
                { allowPropertyAutomation },
            );
        await assert.rejects(create(), /subscription|authori|Pro/i);
        for (const countryCode of [null, "NZ"])
            await assert.rejects(
                create(
                    { ...asset, property: { ...asset.property, countryCode } },
                    true,
                ),
                /Australia|Australian|AU/,
            );
        await assert.rejects(
            create(
                {
                    ...asset,
                    property: { countryCode: "AU", automaticValuation: true },
                },
                true,
            ),
            /address|link/i,
        );
        await assert.rejects(
            create(
                {
                    ...asset,
                    property: {
                        ...asset.property,
                        realestatePropertyId: "not a provider id",
                    },
                },
                true,
            ),
            /address|link/i,
        );
        const deniedCommand: WealthCommand = {
            requestId: randomUUID(),
            action: "asset.create",
            asset,
            finance: { mode: "outright" },
        };
        await assert.rejects(
            writeWealth("property-owner", deniedCommand),
            (error: unknown) =>
                error instanceof PropertyAutomationAuthorizationError &&
                error.code === "property_pro_required",
        );
        assert.equal(
            (
                await db.query(
                    "select count(*) from stash.wealth_request where request_id=$1",
                    [deniedCommand.requestId],
                )
            ).rows[0].count,
            "0",
        );
        const id = (
            await writeWealth("property-owner", deniedCommand, {
                allowPropertyAutomation: true,
            })
        ).id;
        assert.equal(
            (await writeWealth("property-owner", deniedCommand)).id,
            id,
        );
        const command = (action: object, owner = "property-owner") =>
            writeWealth(owner, {
                requestId: randomUUID(),
                ...action,
            } as WealthCommand);
        const update = (
            property: AssetInput["property"],
            allowPropertyAutomation = false,
        ) =>
            writeWealth(
                "property-owner",
                {
                    requestId: randomUUID(),
                    action: "asset.update",
                    id,
                    asset: { ...asset, property },
                    liabilityIds: [],
                },
                { allowPropertyAutomation },
            );
        await assert.rejects(
            command(
                {
                    action: "asset.value",
                    kind: "property",
                    id,
                    value: 200,
                    date: "2026-01-01",
                },
                "other-owner",
            ),
        );
        await update(undefined);
        const {
            claimPropertyValuations: claim,
            completePropertyValuation: complete,
            failPropertyValuation: fail,
        } = await import("../wealth/property-valuations");
        const now = new Date("2028-01-31T12:30:00Z");
        const claims = () => claim({ now, limit: 10, leaseMs: 60000 });
        const [lease] = await claims();
        assert.equal(lease.id, id);
        assert.equal((await claims()).length, 0);
        const quote = {
            apiVersion: "1" as const,
            addressId: "address-AU-123",
            currency: "AUD" as const,
            lastUpdated: "2028-01-30",
            lowRangeValue: 800000,
            midRangeValue: 900000,
            highRangeValue: 1000000,
            confidenceLevel: "medium" as const,
            checkedAt: now.toISOString(),
        };
        assert.equal(await complete(lease, quote, { now }), "updated");
        assert.equal(await complete(lease, quote, { now }), "superseded");
        let row = (
            await db.query("select * from stash.property where id=$1", [id])
        ).rows[0];
        assert.equal(row.wealth_current_value, "900000.00");
        assert.equal(
            row.valuation_next_check_at.toISOString(),
            "2028-02-29T12:30:00.000Z",
        );
        assert.deepEqual(row.valuation_estimate, quote);
        assert.equal(
            (
                await db.query(
                    "select count(*) from stash.asset_valuation where asset_id=$1",
                    [id],
                )
            ).rows[0].count,
            "1",
        );
        const next = new Date("2028-02-29T12:30:00Z");
        const [duplicate] = await claim({
            now: next,
            limit: 1,
            leaseMs: 60000,
        });
        assert.equal(
            await complete(duplicate, quote, { now: next }),
            "unchanged",
        );
        assert.equal(
            (
                await db.query(
                    "select count(*) from stash.asset_valuation where asset_id=$1",
                    [id],
                )
            ).rows[0].count,
            "1",
        );
        await db.query(
            "update stash.property set valuation_next_check_at=null where id=$1",
            [id],
        );
        const [expired] = await claims();
        const later = new Date(now.getTime() + 60001);
        const [reclaimed] = await claim({
            now: later,
            limit: 1,
            leaseMs: 60000,
        });
        assert.notEqual(expired.token, reclaimed.token);
        assert.equal(
            await complete(expired, quote, { now: later }),
            "superseded",
        );
        await command({
            action: "asset.value",
            kind: "property",
            id,
            value: 1200000,
            date: "2028-02-01",
        });
        assert.equal(
            await complete(reclaimed, quote, { now: later }),
            "superseded",
        );
        await db.query(
            "update stash.property set valuation_next_check_at=null where id=$1",
            [id],
        );
        const [manualProtected] = await claims();
        assert.equal(
            await complete(manualProtected, quote, { now }),
            "unchanged",
        );
        assert.equal(
            (
                await db.query(
                    "select wealth_current_value from stash.property where id=$1",
                    [id],
                )
            ).rows[0].wealth_current_value,
            "1200000.00",
        );
        const current = {
            ...asset,
            currentValue: 1200000,
            valuationDate: "2028-02-01",
        };
        const change = (
            property: AssetInput["property"],
            allowPropertyAutomation = false,
        ) =>
            writeWealth(
                "property-owner",
                {
                    requestId: randomUUID(),
                    action: "asset.update",
                    id,
                    asset: { ...current, property },
                    liabilityIds: [],
                },
                { allowPropertyAutomation },
            );
        await db.query(
            "update stash.property set valuation_next_check_at=null where id=$1",
            [id],
        );
        const [optedOut] = await claims();
        await change({ automaticValuation: false });
        assert.equal(await complete(optedOut, quote, { now }), "superseded");
        assert.equal((await claims()).length, 0);
        await assert.rejects(
            change({ automaticValuation: true }),
            /subscription|authori|Pro/i,
        );
        await change({ automaticValuation: true }, true);
        const [relinked] = await claims();
        await assert.rejects(
            change({ realestatePropertyId: "address-2" }),
            /subscription|authori|Pro/i,
        );
        await change({ realestatePropertyId: "address-2" }, true);
        assert.equal(await complete(relinked, quote, { now }), "superseded");
        await change({ addressLine1: "2 Different Street" });
        row = (await db.query("select * from stash.property where id=$1", [id]))
            .rows[0];
        assert.equal(row.au_realestate_property_id, null);
        assert.equal(row.automatic_valuation, false);
        assert.equal((await claims()).length, 0);
        const foreign = (
            await create(
                {
                    ...asset,
                    currency: "NZD",
                    property: {
                        ...asset.property,
                        realestatePropertyId: "nz-address",
                    },
                },
                true,
            )
        ).id;
        const [fxClaim] = await claims();
        const fxQuote = { ...quote, addressId: "nz-address" };
        assert.equal(
            await complete(fxClaim, fxQuote, { now }),
            "fx_unavailable",
        );
        row = (
            await db.query("select * from stash.property where id=$1", [
                foreign,
            ])
        ).rows[0];
        assert.equal(row.wealth_current_value, "100.00");
        assert.equal(row.valuation_last_error_code, "fx_unavailable");
        await db.query(
            "insert into stash.market_fx(currency,date,rate,observed_at) values ('AUD','2028-01-29',1.5,'2028-01-29'),('NZD','2028-01-29',1.65,'2028-01-29')",
        );
        await db.query(
            "update stash.property set valuation_next_check_at=null where id=$1",
            [foreign],
        );
        const [converted] = await claims();
        assert.equal(await complete(converted, fxQuote, { now }), "updated");
        row = (
            await db.query("select * from stash.property where id=$1", [
                foreign,
            ])
        ).rows[0];
        assert.equal(row.wealth_current_value, "990000.00");
        const observation = (
            await db.query(
                "select * from stash.property_valuation_observation where property_id=$1",
                [foreign],
            )
        ).rows[0];
        assert.equal(observation.aud_rate, "1.5");
        assert.equal(observation.target_rate, "1.65");
        await db.query(
            "update stash.property set valuation_next_check_at=null where id=$1",
            [foreign],
        );
        const [failed] = await claims();
        await fail(failed, "data_unavailable", { now, retryAfterMs: 60000 });
        row = (
            await db.query("select * from stash.property where id=$1", [
                foreign,
            ])
        ).rows[0];
        assert.equal(row.wealth_current_value, "990000.00");
        assert.equal(row.valuation_last_error_code, "data_unavailable");
        assert.equal(
            row.valuation_next_check_at.toISOString(),
            "2028-01-31T12:31:00.000Z",
        );
        await db.query(
            "update stash.property set valuation_next_check_at=null where id=$1",
            [foreign],
        );
        const [archived] = await claims();
        await command({
            action: "asset.archive",
            id: foreign,
            kind: "property",
        });
        assert.equal(await complete(archived, fxQuote, { now }), "superseded");

        // An independent transaction holding one row must not block another due property.
        const parallelIds = [
            (
                await create(
                    {
                        ...asset,
                        property: {
                            ...asset.property,
                            realestatePropertyId: "parallel-1",
                        },
                    },
                    true,
                )
            ).id,
            (
                await create(
                    {
                        ...asset,
                        property: {
                            ...asset.property,
                            realestatePropertyId: "parallel-2",
                        },
                    },
                    true,
                )
            ).id,
        ];
        await db.query("begin");
        await db.query("select id from stash.property where id=$1 for update", [
            parallelIds[0],
        ]);
        const [unlocked] = await claims();
        assert.equal(unlocked.id, parallelIds[1]);
        await db.query("rollback");
        const [locked] = await claims();
        assert.equal(locked.id, parallelIds[0]);
        const concurrent = await Promise.all([
            complete(locked, { ...quote, addressId: "parallel-1" }, { now }),
            complete(locked, { ...quote, addressId: "parallel-1" }, { now }),
        ]);
        assert.deepEqual(concurrent.sort(), ["superseded", "updated"]);
        assert.equal(
            (
                await db.query(
                    "select count(*) from stash.asset_valuation where asset_id=$1",
                    [locked.id],
                )
            ).rows[0].count,
            "1",
        );

        // A failed audit insert must roll back history, financial value and the lease together.
        await db.query(
            "create function stash.reject_property_audit() returns trigger language plpgsql as $$ begin raise exception 'test audit rejection'; end $$",
        );
        await db.query(
            "create trigger test_reject_property_audit before insert on stash.property_valuation_observation for each row execute function stash.reject_property_audit()",
        );
        await assert.rejects(
            complete(unlocked, { ...quote, addressId: "parallel-2" }, { now }),
            /test audit rejection/,
        );
        assert.equal(
            (
                await db.query(
                    "select count(*) from stash.asset_valuation where asset_id=$1",
                    [unlocked.id],
                )
            ).rows[0].count,
            "0",
        );
        assert.equal(
            (
                await db.query(
                    "select wealth_current_value from stash.property where id=$1",
                    [unlocked.id],
                )
            ).rows[0].wealth_current_value,
            "100.00",
        );
        await db.query(
            "drop trigger test_reject_property_audit on stash.property_valuation_observation",
        );
        assert.equal(
            await complete(
                unlocked,
                { ...quote, addressId: "parallel-2" },
                { now },
            ),
            "updated",
        );

        // Provider regressions cannot rewrite an earlier applied estimate or create new history.
        await db.query(
            "update stash.property set valuation_next_check_at=null where id=$1",
            [locked.id],
        );
        const [regressed] = await claims();
        assert.equal(
            await complete(
                regressed,
                {
                    ...quote,
                    addressId: "parallel-1",
                    lastUpdated: "2028-01-29",
                    midRangeValue: 850000,
                },
                { now },
            ),
            "unchanged",
        );
        assert.equal(
            (
                await db.query(
                    "select wealth_current_value from stash.property where id=$1",
                    [locked.id],
                )
            ).rows[0].wealth_current_value,
            "900000.00",
        );

        const noFreshFx = (
            await create(
                {
                    ...asset,
                    currency: "USD",
                    property: {
                        ...asset.property,
                        realestatePropertyId: "stale-fx",
                    },
                },
                true,
            )
        ).id;
        const fxNow = new Date("2028-02-07T12:00:00Z");
        const fxClaims = () => claim({ now: fxNow, limit: 10, leaseMs: 60000 });
        const staleFxQuote = {
            ...quote,
            addressId: "stale-fx",
            lastUpdated: "2028-02-07",
            checkedAt: fxNow.toISOString(),
        };
        const [staleFx] = await fxClaims();
        assert.equal(staleFx.id, noFreshFx);
        assert.equal(
            await complete(staleFx, staleFxQuote, { now: fxNow }),
            "fx_unavailable",
        );
        await db.query(
            "update stash.property set valuation_next_check_at=null where id=$1",
            [noFreshFx],
        );
        await db.query(
            "insert into stash.market_fx(currency,date,rate,observed_at) values ('AUD','2028-02-08',2,'2028-02-08')",
        );
        const [futureFx] = await fxClaims();
        assert.equal(
            await complete(futureFx, staleFxQuote, { now: fxNow }),
            "fx_unavailable",
        );
        await db.query(
            "update stash.property set valuation_next_check_at=null where id=$1",
            [noFreshFx],
        );
        await db.query(
            "insert into stash.market_fx(currency,date,rate,observed_at) values ('AUD','2028-02-07',1.5,'2028-02-07')",
        );
        const [usd] = await fxClaims();
        assert.equal(
            await complete(usd, staleFxQuote, { now: fxNow }),
            "updated",
        );
        assert.equal(
            (
                await db.query(
                    "select wealth_current_value from stash.property where id=$1",
                    [noFreshFx],
                )
            ).rows[0].wealth_current_value,
            "600000.00",
        );

        const portfolio = await readPortfolio(
            "property-owner",
            await createDatabaseClient(),
        );
        const displayed = portfolio.assets.find(
            (value) => value.id === locked.id,
        )?.property;
        assert.equal(displayed?.countryCode, "AU");
        assert.equal(displayed?.automaticValuation, true);
        assert.equal(
            displayed?.valuationSync?.lastCheckedAt,
            now.toISOString(),
        );
        assert.deepEqual(displayed?.valuationSync?.estimate, {
            ...quote,
            addressId: "parallel-1",
        });
        await assert.rejects(
            claim({
                now,
                limit: 1,
                leaseMs: 60000,
                signal: AbortSignal.abort(),
            }),
        );
        await promisify(execFile)(
            process.execPath,
            [
                "--import",
                "tsx",
                "--conditions=react-server",
                "tests/asset-details.integration.ts",
            ],
            { env: process.env },
        );
        // A day-only estimate cannot establish it is newer than a manual value from that day.
        const sameDayId = (
            await create(
                {
                    ...asset,
                    property: {
                        ...asset.property,
                        realestatePropertyId: "same-day-manual",
                    },
                },
                true,
            )
        ).id;
        await writeWealth("property-owner", {
            requestId: randomUUID(),
            action: "asset.value",
            kind: "property",
            id: sameDayId,
            value: 1234567,
            date: "2028-01-30",
        });
        const sameDayClaim = (await claims()).find(
            (entry) => entry.id === sameDayId,
        );
        assert.ok(sameDayClaim);
        const sameDayQuote = { ...quote, addressId: "same-day-manual" };
        await assert.rejects(
            complete(
                sameDayClaim,
                { ...sameDayQuote, checkedAt: "2028-02-05T00:00:00Z" },
                { now },
            ),
            /future/,
        );
        assert.equal(
            await complete(sameDayClaim, sameDayQuote, { now }),
            "unchanged",
        );
        assert.equal(
            (
                await db.query(
                    "select wealth_current_value from stash.property where id=$1",
                    [sameDayId],
                )
            ).rows[0].wealth_current_value,
            "1234567.00",
        );
        assert.equal(
            (
                await db.query(
                    "select count(*)::int as count from stash.property_valuation_observation where property_id=$1",
                    [sameDayId],
                )
            ).rows[0].count,
            0,
        );
        await db.query(
            "update stash.property set valuation_next_check_at=null where id=$1",
            [sameDayId],
        );
        const laterSource = (await claims()).find(
            (entry) => entry.id === sameDayId,
        );
        assert.ok(laterSource);
        assert.equal(
            await complete(
                laterSource,
                { ...sameDayQuote, lastUpdated: "2028-01-31" },
                { now },
            ),
            "updated",
        );

        // Confirming an inert legacy link may select the very same provider ID.
        const legacyId = (
            await db.query(
                `select id from stash.property where "user"='legacy-property-owner'`,
            )
        ).rows[0].id;
        const confirmation: WealthCommand = {
            requestId: randomUUID(),
            action: "asset.update",
            id: legacyId,
            asset: {
                ...asset,
                property: {
                    ...asset.property,
                    realestatePropertyId: "legacy-reference",
                },
            },
            liabilityIds: [],
        };
        await assert.rejects(
            writeWealth("legacy-property-owner", confirmation),
            PropertyAutomationAuthorizationError,
        );
        await writeWealth("legacy-property-owner", confirmation, {
            allowPropertyAutomation: true,
        });
        const confirmed = (
            await db.query(
                "select country_code,automatic_valuation,au_realestate_property_id from stash.property where id=$1",
                [legacyId],
            )
        ).rows[0];
        assert.equal(confirmed.country_code, "AU");
        assert.equal(confirmed.automatic_valuation, true);
        assert.equal(confirmed.au_realestate_property_id, "legacy-reference");

        // Older rows use the generic code. Both classifications must block other addresses until the deadline.
        const limited = (await claims()).find((entry) => entry.id === legacyId);
        assert.ok(limited);
        assert.equal(limited.previousRateLimitMs, 0);
        await fail(limited, "rate_limited", { now, retryAfterMs: 3_600_000 });
        const another = await create(
            {
                ...asset,
                property: {
                    ...asset.property,
                    realestatePropertyId: "other-due-address",
                },
            },
            true,
        );
        assert.deepEqual(await claims(), []);

        const firstRetry = new Date(now.getTime() + 3_600_000);
        const resumed = await claim({
            now: firstRetry,
            limit: 100,
            leaseMs: 60_000,
        });
        const retried = resumed.find((entry) => entry.id === limited.id);
        assert.ok(retried);
        assert.equal(retried.previousRateLimitMs, 3_600_000);
        assert.equal(
            resumed.find((entry) => entry.id === another.id)
                ?.previousRateLimitMs,
            0,
        );

        await fail(retried, "provider_rate_limited", {
            now: firstRetry,
            retryAfterMs: 7_200_000,
        });
        const duringCooldown = new Date(firstRetry.getTime() + 60_001);
        assert.deepEqual(
            await claim({ now: duringCooldown, limit: 100, leaseMs: 60_000 }),
            [],
        );

        const secondRetry = new Date(firstRetry.getTime() + 7_200_000);
        const ready = await claim({
            now: secondRetry,
            limit: 100,
            leaseMs: 60_000,
        });
        const recovered = ready.find((entry) => entry.id === legacyId);
        assert.ok(recovered);
        assert.equal(recovered.previousRateLimitMs, 7_200_000);

        // A usable quote after the cooldown must restore the normal monthly cycle and the saved midpoint.
        assert.equal(
            await complete(
                recovered,
                { ...quote, addressId: recovered.addressId },
                { now: secondRetry },
            ),
            "updated",
        );
        const restored = (
            await db.query(
                "select wealth_current_value, valuation_last_error_code, valuation_next_check_at from stash.property where id=$1",
                [legacyId],
            )
        ).rows[0];
        assert.equal(restored.wealth_current_value, "900000.00");
        assert.equal(restored.valuation_last_error_code, null);
        assert.equal(
            restored.valuation_next_check_at.toISOString(),
            "2028-02-29T15:30:00.000Z",
        );

        // A 429 received after an archive still gates newly linked properties, without reviving the archived check.
        const archivedInFlight = ready.find((entry) => entry.id === another.id);
        assert.ok(archivedInFlight);
        await command({
            action: "asset.archive",
            kind: "property",
            id: another.id,
        });
        const afterArchive = new Date(secondRetry.getTime() + 3_600_000);
        for (const retryAfterMs of [3_600_000, 60_000]) {
            const receipt = await fail(
                archivedInFlight,
                "provider_rate_limited",
                { now: secondRetry, retryAfterMs },
            );
            assert.deepEqual(receipt, {
                retryAt: afterArchive,
                propertyRetryScheduled: false,
            });
        }
        const linkedAfterLimit = await create(
            {
                ...asset,
                property: {
                    ...asset.property,
                    realestatePropertyId: "linked-after-limit",
                },
            },
            true,
        );
        assert.deepEqual(
            await claim({ now: secondRetry, limit: 100, leaseMs: 60_000 }),
            [],
        );
        const available = await claim({
            now: afterArchive,
            limit: 100,
            leaseMs: 60_000,
        });
        assert.ok(available.some((entry) => entry.id === linkedAfterLimit.id));
    } finally {
        await closeDatabase();
        await db.end();
        process.env.DATABASE_URL = originalURL;
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
