import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

import pg from "pg";

import { selectHoldingPriceSource } from "../market/holdings";
import { readMarketPrices } from "../market/read";
import { saveMarketObservation } from "../market/store";
import { migrateDatabase } from "../scripts/migrations.mjs";
import { closeDatabase, inTransaction } from "../transaction";
import { updatePrice } from "../wealth/investments";
import { claimMetalRequest } from "../wealth/metals/repository";

test("Pro market cache, decimal valuation, ownership, provider quota, stale data and concurrency", {
    timeout: 60000,
}, async () => {
    const originalURL = process.env.DATABASE_URL;
    assert.ok(originalURL);
    const admin = new pg.Client({ connectionString: originalURL });
    await admin.connect();
    const name = `stash_market_${randomBytes(8).toString("hex")}`;
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(originalURL);
    url.pathname = `/${name}`;
    process.env.DATABASE_URL = url.href;
    const db = new pg.Client({ connectionString: url.href });
    try {
        await db.connect();
        await migrateDatabase(db);
        await db.query(
            `insert into stash."user"(id,email,username) values ('fixture-market-owner','market@example.invalid','market-owner'),('fixture-other-owner','other@example.invalid','other-owner')`,
        );
        await db.query("update stash.instance_config set currency='AUD'");
        const ids = (
            await db.query(`insert into stash.holding("user",symbol,name,type,currency,current_price,units) values
            ('fixture-market-owner','BTC','Bitcoin','crypto','AUD',123,2),
            ('fixture-other-owner','BTC','Bitcoin','crypto','AUD',456,3) returning id,"user"`)
        ).rows;
        const own = ids.find((row) => row.user === "fixture-market-owner").id;
        const other = ids.find((row) => row.user === "fixture-other-owner").id;
        const settings = {
            metals: true,
            crypto: true,
            signal: new AbortController().signal,
            now: new Date("2026-10-28T01:00:00Z"),
        };
        const rates = {
            AUD: "1.50000000000000000001",
            NZD: null,
            CAD: null,
            GBP: null,
            EUR: null,
            DKK: null,
            NOK: null,
            PLN: null,
            SEK: null,
            BRL: null,
        };
        const fx = {
            kind: "fx" as const,
            base: "USD" as const,
            rows: [{ date: "2026-10-28", asOf: "2026-10-28T00:00:00Z", rates }],
        };
        await saveMarketObservation(fx, settings);
        const quote = {
            kind: "crypto" as const,
            symbol: "BTC" as const,
            currency: "USD" as const,
            unit: "coin" as const,
            price: "100.1234567890123456789",
            asOf: "2026-10-28T00:30:00Z",
        };
        await saveMarketObservation(quote, settings);
        assert.equal(
            (
                await db.query(
                    "select current_price from stash.holding where id=$1",
                    [own],
                )
            ).rows[0].current_price,
            "123.00000000",
        );
        await assert.rejects(
            inTransaction((sql) =>
                selectHoldingPriceSource(
                    sql,
                    "fixture-other-owner",
                    own,
                    "stash_pro",
                ),
            ),
        );
        await inTransaction((sql) =>
            selectHoldingPriceSource(
                sql,
                "fixture-market-owner",
                own,
                "stash_pro",
            ),
        );
        let holding = (
            await db.query(
                "select current_price,price_source,price_observed_at,price_fx_date from stash.holding where id=$1",
                [own],
            )
        ).rows[0];
        assert.equal(holding.current_price, "150.18518518");
        assert.equal(holding.price_source, "stash_pro");
        assert.equal(
            holding.price_observed_at.toISOString(),
            quote.asOf.replace("Z", ".000Z"),
        );
        assert.equal(
            (
                await db.query(
                    "select current_price from stash.holding where id=$1",
                    [other],
                )
            ).rows[0].current_price,
            "456.00000000",
        );
        assert.equal((await readMarketPrices()).quotes[0].price, quote.price);
        await saveMarketObservation(
            {
                ...fx,
                rows: [{ ...fx.rows[0], rates: { ...rates, AUD: null } }],
            },
            settings,
        );
        assert.equal(
            (
                await db.query(
                    "select rate::text from stash.market_fx where currency='AUD'",
                )
            ).rows[0].rate,
            rates.AUD,
        );
        await Promise.all([
            saveMarketObservation(quote, settings),
            saveMarketObservation(
                { ...quote, price: "1", asOf: "2026-10-27T00:00:00Z" },
                settings,
            ),
        ]);
        assert.equal((await readMarketPrices()).quotes[0].price, quote.price);
        await inTransaction((sql) =>
            updatePrice(sql, "fixture-market-owner", {
                action: "investment.price",
                id: own,
                price: 200,
                date: "2026-10-28",
            }),
        );
        await saveMarketObservation(
            { ...quote, price: "300", asOf: "2026-10-28T00:45:00Z" },
            settings,
        );
        holding = (
            await db.query(
                "select current_price,price_source from stash.holding where id=$1",
                [own],
            )
        ).rows[0];
        assert.equal(holding.current_price, "200.00000000");
        assert.equal(holding.price_source, "manual");
        const metal = {
            kind: "metal" as const,
            symbol: "XAU" as const,
            currency: "USD" as const,
            unit: "troy_ounce" as const,
            price: "3110.34768",
            asOf: "2026-10-28T00:30:00Z",
        };
        await Promise.all([
            saveMarketObservation(metal, settings),
            saveMarketObservation(metal, settings),
        ]);
        const price = (
            await db.query(
                "select provider,price_per_gram::text,price_per_troy_ounce::text from stash.precious_metal_price",
            )
        ).rows[0];
        assert.equal(price.provider, "stash_pro");
        assert.equal(Number(price.price_per_gram), 150);
        assert.equal(
            (
                await db.query(
                    "select count(*)::int as n from stash.precious_metal_price",
                )
            ).rows[0].n,
            1,
        );
        assert.ok(
            await inTransaction((sql) =>
                claimMetalRequest(sql, "XAU", settings.now),
            ),
            "Pro refresh must not consume GoldAPI's daily claim",
        );
        const controller = new AbortController();
        controller.abort();
        await assert.rejects(
            saveMarketObservation(
                { ...quote, symbol: "ETH" },
                { ...settings, signal: controller.signal },
            ),
        );
        assert.equal(
            (
                await db.query(
                    "select count(*)::int as n from stash.market_quote where symbol='ETH'",
                )
            ).rows[0].n,
            0,
        );
        await assert.rejects(
            saveMarketObservation(
                { ...quote, asOf: "2099-01-01T00:00:00Z" },
                settings,
            ),
        );
        const cached = await readMarketPrices();
        assert.equal(
            cached.rates.find((row) => row.currency === "NZD")?.rate,
            null,
        );
        assert.equal(cached.base, "USD");
    } finally {
        await closeDatabase();
        await db.end();
        process.env.DATABASE_URL = originalURL;
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
