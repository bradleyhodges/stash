/** Real persistence checks run in one rollback-only transaction, without provider calls. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type {
    MetalQuoteInput,
    MetalSymbol,
} from "@repo/shared/wealth/metals/types";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import type { AssetInput, OtherAssetDetails } from "@repo/shared/wealth/types";
import { inTransaction, transactionClient } from "../transaction";
import {
    claimMetalRequest,
    recordMetalPrice,
} from "../wealth/metals/repository";
import { wealthToday } from "../wealth/reporting-date";
import { writeWealthInTransaction } from "../wealth/write";

const asset = (
    type: OtherAssetDetails["type"],
    quantityGrams: number | null,
): AssetInput => ({
    kind: "other",
    name: `Fixture ${type}`,
    currency: "NZD",
    purchaseValue: 75,
    currentValue: 90,
    valuationDate: "2000-01-01",
    isPrimaryResidence: false,
    other: { type, quantityGrams },
});

function quote(
    metal: MetalSymbol,
    pricePerGram: number,
    observedAt: string,
): MetalQuoteInput {
    return {
        metal,
        currency: "NZD",
        observedAt,
        marketOpenAt: "2001-01-01T00:00:00.000Z",
        exchange: "TEST_EXCHANGE",
        symbol: `${metal}NZD`,
        pricePerGram,
        pricePerTroyOunce: 4000.12345678,
        openPrice: 3950,
        previousClosePrice: 3925,
        lowPrice: 3900,
        highPrice: 4050,
        change: 75.12345678,
        changePercent: 1.913,
        ask: 4010,
        bid: 3990,
        spread: { value: 20, percentage: 0.5 },
        range: { value: 150, percentage: 3.85 },
        pricePerUnit: { gram: pricePerGram, kilogram: pricePerGram * 1000 },
        meltPricePerGram: { "24k": pricePerGram, "18k": pricePerGram * 0.75 },
        currencyInfo: { code: "NZD", name: "New Zealand Dollar" },
        raw: { fixture: true, metal, nested: { complete: [1, 2, 3] } },
    };
}

function verifySchema() {
    const parse = (details: unknown) =>
        wealthCommandSchema.safeParse({
            requestId: randomUUID(),
            action: "asset.create",
            finance: { mode: "outright" },
            asset: { ...asset("gold", 1), other: details },
        });
    for (const type of ["gold", "silver", "platinum"] as const) {
        assert.ok(parse({ type, quantityGrams: 0.000001 }).success);
        assert.ok(parse({ type, quantityGrams: 1_000_000 }).success);
        for (const quantityGrams of [
            null,
            0,
            -1,
            1_000_001,
            0.0000001,
            Infinity,
            NaN,
        ])
            assert.equal(parse({ type, quantityGrams }).success, false);
    }
    assert.ok(parse({ type: "other", quantityGrams: null }).success);
    assert.equal(parse({ type: "other", quantityGrams: 1 }).success, false);
    assert.equal(
        parse({ type: "gold", quantityGrams: 1, mode: "manual" }).success,
        false,
    );
    assert.equal(parse({ type: "palladium", quantityGrams: 1 }).success, false);
    assert.ok(
        parse(undefined).success,
        "Older clients can omit Other asset details",
    );
}

async function main() {
    verifySchema();
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    const rollback = Symbol("rollback");
    const user = `test-metals-${randomUUID()}`;
    const other = `test-metals-${randomUUID()}`;
    const requestIds: string[] = [];
    let verified = false;
    const [{ currency: originalCurrency }] = await db<{ currency: string }[]>`
        select currency from stash.instance_config where singleton`;
    try {
        try {
            await inTransaction(async (sql) => {
                for (const id of [user, other])
                    await sql`insert into stash."user"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
                await sql`update stash.instance_config set currency='NZD' where singleton`;
                const run = (input: object, owner = user) =>
                    writeWealthInTransaction(
                        sql,
                        owner,
                        wealthCommandSchema.parse({
                            ...input,
                            requestId: randomUUID(),
                        }),
                    );
                const create = async (input: AssetInput, owner = user) =>
                    (
                        await run(
                            {
                                action: "asset.create",
                                asset: input,
                                finance: { mode: "outright" },
                            },
                            owner,
                        )
                    ).id;
                const read = async (id: string) =>
                    (
                        await sql<
                            {
                                name: string;
                                current_value: string;
                                quantity_grams: string | null;
                                asset_type: string;
                                metal_price_id: string | null;
                                valuation_date: string | null;
                            }[]
                        >`select name,current_value,quantity_grams,asset_type,metal_price_id,valuation_date
                    from stash.other_asset where id=${id}`
                    )[0];
                const history = async (id: string) => [
                    ...(await sql<
                        {
                            id: string;
                            date: string;
                            value: string;
                            quantity_grams: string | null;
                            metal_price_id: string | null;
                        }[]
                    >`select id,date,value,quantity_grams,metal_price_id from stash.asset_valuation
                    where asset_id=${id} order by date,id`),
                ];
                const reserve = async (metal: MetalSymbol, date: string) => {
                    const request = await claimMetalRequest(
                        sql,
                        metal,
                        new Date(`${date}T04:00:00.000Z`),
                    );
                    assert.ok(
                        request,
                        `Fixture day ${date}/${metal} must be available`,
                    );
                    requestIds.push(request.id);

                    return request.id;
                };
                const canLockMetalValuations = () =>
                    inTransaction(async (contender) => {
                        const [{ acquired }] = await contender<
                            { acquired: boolean }[]
                        >`
                        select pg_try_advisory_xact_lock(hashtextextended('goldapi:asset-valuations',0)) as acquired`;

                        return acquired;
                    });

                const daily = new Date("2040-06-15T04:00:00.000Z");
                for (const metal of ["XAU", "XAG", "XPT"] as const) {
                    const request = await claimMetalRequest(sql, metal, daily);
                    assert.ok(request);
                    requestIds.push(request.id);
                    assert.equal(request.currency, "NZD");
                    assert.equal(request.price_date, "2040-06-15");
                    assert.equal(
                        await claimMetalRequest(sql, metal, daily),
                        null,
                        "Only one request per metal per day",
                    );
                }
                await sql`update stash.precious_metal_request set status='failed',completed_at=now()
                    where id=${requestIds[0]}`;
                assert.equal(
                    await claimMetalRequest(sql, "XAU", daily),
                    null,
                    "Failed requests must not retry the same day",
                );
                const seeded = await sql<{ id: string }[]>`
                    insert into stash.precious_metal_request(price_date,metal,currency,started_at,status,completed_at)
                    select '2038-01-01'::date+i,'XAU','NZD','2040-06-01T00:00:00Z'::timestamptz,
                        case when i%2=0 then 'failed' else 'complete' end,now()
                    from generate_series(0,95) as i returning id`;
                requestIds.push(...seeded.map((row) => row.id));
                const finalRequest = await claimMetalRequest(
                    sql,
                    "XAU",
                    new Date("2040-06-16T04:00:00.000Z"),
                );
                assert.ok(finalRequest, "The 100th request remains available");
                requestIds.push(finalRequest.id);
                assert.equal(
                    await claimMetalRequest(
                        sql,
                        "XAG",
                        new Date("2040-06-16T04:00:00.000Z"),
                    ),
                    null,
                    "Pending, failed and complete requests all count toward the monthly cap",
                );
                const nextMonth = await claimMetalRequest(
                    sql,
                    "XAU",
                    new Date("2040-07-01T04:00:00.000Z"),
                );
                assert.ok(
                    nextMonth,
                    "Quota resets for a new UTC calendar month",
                );
                requestIds.push(nextMonth.id);

                const [{ count: cached }] = await sql<{ count: number }[]>`
                    select count(*)::int as count from stash.precious_metal_price where currency='NZD'`;
                assert.equal(
                    cached,
                    0,
                    "The fixture currency must have no pre-existing shared quotes",
                );
                const lockRequest = await reserve("XAU", "2000-12-31");
                const releaseQuote = Symbol("release quote lock");
                await assert.rejects(
                    () =>
                        sql.savepoint(async (save) => {
                            await recordMetalPrice(
                                save,
                                lockRequest,
                                quote("XAU", 100, "2000-12-31T04:00:00.000Z"),
                            );
                            assert.equal(
                                await canLockMetalValuations(),
                                false,
                                "Quote writes must exclude concurrent holding saves until the transaction finishes",
                            );
                            throw releaseQuote;
                        }),
                    (error) => error === releaseQuote,
                );
                assert.equal(
                    await canLockMetalValuations(),
                    true,
                    "Rolling back a quote write must release its transaction lock",
                );
                const goldInput = asset("gold", 1.234567);
                const gold = await create(goldInput);
                assert.equal(
                    await canLockMetalValuations(),
                    false,
                    "Holding creation must exclude quote writes until the holding can see the new cache",
                );
                const secondGold = await create(asset("gold", 10));
                const anotherOwnersGold = await create(asset("gold", 2), other);
                const archived = await create(asset("gold", 3));
                const silver = await create(asset("silver", 5));
                const platinum = await create(asset("platinum", 6));
                const manual = await create(asset("other", null));
                assert.notEqual(
                    gold,
                    secondGold,
                    "Holdings of the same metal remain distinct assets",
                );
                assert.equal(
                    (await read(gold)).current_value,
                    "90.00",
                    "A holding may have an opening value before its first quote",
                );
                await run({
                    action: "asset.archive",
                    id: archived,
                    kind: "other",
                });
                const foreign = await create({
                    ...asset("gold", 4),
                    currency: "USD",
                });

                const goldRequest = await reserve("XAU", "2001-01-02");
                const goldQuote = quote(
                    "XAU",
                    123.45678912,
                    "2001-01-01T18:00:00.000Z",
                );
                for (const invalid of [
                    { ...goldQuote, metal: "XAG" as const },
                    { ...goldQuote, currency: "USD" },
                ])
                    await assert.rejects(
                        () =>
                            sql.savepoint((tx) =>
                                recordMetalPrice(tx, goldRequest, invalid),
                            ),
                        /reserved request/,
                    );
                const quoteId = await recordMetalPrice(
                    sql,
                    goldRequest,
                    goldQuote,
                );
                const [storedQuote] = await sql<
                    { row: Record<string, unknown> }[]
                >`
                    select to_jsonb(p) as row from stash.precious_metal_price p where id=${quoteId}`;
                const stored = storedQuote.row;
                for (const [column, expected] of Object.entries({
                    request_id: goldRequest,
                    metal: goldQuote.metal,
                    currency: goldQuote.currency,
                    price_date: "2001-01-02",
                    exchange: goldQuote.exchange,
                    provider_symbol: goldQuote.symbol,
                    price_per_gram: goldQuote.pricePerGram,
                    price_per_troy_ounce: goldQuote.pricePerTroyOunce,
                    open_price: goldQuote.openPrice,
                    previous_close_price: goldQuote.previousClosePrice,
                    low_price: goldQuote.lowPrice,
                    high_price: goldQuote.highPrice,
                    change: goldQuote.change,
                    change_percent: goldQuote.changePercent,
                    ask: goldQuote.ask,
                    bid: goldQuote.bid,
                    spread: goldQuote.spread,
                    day_range: goldQuote.range,
                    price_per_unit: goldQuote.pricePerUnit,
                    melt_price_per_gram: goldQuote.meltPricePerGram,
                    currency_info: goldQuote.currencyInfo,
                    raw_response: goldQuote.raw,
                }))
                    assert.deepEqual(
                        stored[column],
                        expected,
                        `Quote field ${column} must round trip`,
                    );
                assert.equal(
                    new Date(String(stored.observed_at)).toISOString(),
                    goldQuote.observedAt,
                );
                assert.equal(
                    new Date(String(stored.market_open_at)).toISOString(),
                    goldQuote.marketOpenAt,
                );
                const [completed] = await sql<
                    { status: string; completed_at: string | null }[]
                >`
                    select status,completed_at from stash.precious_metal_request where id=${goldRequest}`;
                assert.equal(completed.status, "complete");
                assert.ok(completed.completed_at);
                await assert.rejects(
                    () =>
                        sql.savepoint((tx) =>
                            recordMetalPrice(tx, goldRequest, goldQuote),
                        ),
                    /reserved request/,
                );

                assert.equal(
                    (await read(gold)).current_value,
                    "152.42",
                    "Multiply precise grams and price, then round the final value",
                );
                assert.equal((await read(secondGold)).current_value, "1234.57");
                assert.equal(
                    (await read(anotherOwnersGold)).current_value,
                    "246.91",
                    "All owners share the same provider quote",
                );
                assert.equal((await read(archived)).current_value, "90.00");
                assert.equal((await read(foreign)).current_value, "90.00");
                assert.equal((await read(silver)).current_value, "90.00");
                assert.equal((await read(platinum)).current_value, "90.00");
                assert.equal((await read(manual)).current_value, "90.00");
                const firstHistory = await history(gold);
                assert.equal(firstHistory.length, 2);
                assert.deepEqual(
                    { ...firstHistory[1], id: undefined },
                    {
                        id: undefined,
                        date: "2001-01-02",
                        value: "152.42",
                        quantity_grams: "1.234567",
                        metal_price_id: quoteId,
                    },
                );

                await run({
                    action: "asset.update",
                    id: gold,
                    asset: {
                        ...goldInput,
                        name: "Renamed gold",
                        currentValue: 999999,
                    },
                    liabilityIds: [],
                });
                assert.equal(
                    (await read(gold)).current_value,
                    "152.42",
                    "Metadata updates cannot override the cached value",
                );
                assert.equal((await read(gold)).metal_price_id, quoteId);
                assert.deepEqual(
                    await history(gold),
                    firstHistory,
                    "Metadata-only changes must not create or rewrite valuation history",
                );
                await run({
                    action: "asset.update",
                    id: gold,
                    asset: {
                        ...goldInput,
                        other: { type: "gold", quantityGrams: 2 },
                    },
                    liabilityIds: [],
                });
                assert.equal((await read(gold)).current_value, "246.91");
                const afterQuantity = await history(gold);
                assert.deepEqual(
                    afterQuantity.slice(0, 2),
                    firstHistory,
                    "Past valuations must retain the quantity held on their date",
                );
                assert.equal(afterQuantity.at(-1)?.quantity_grams, "2.000000");
                assert.equal(afterQuantity.at(-1)?.date, wealthToday());
                assert.equal(afterQuantity.at(-1)?.metal_price_id, quoteId);
                await run({
                    action: "asset.update",
                    id: gold,
                    asset: {
                        ...goldInput,
                        other: undefined,
                        name: "Legacy caller",
                    },
                    liabilityIds: [],
                });
                assert.equal((await read(gold)).asset_type, "gold");
                assert.equal(
                    (await read(gold)).quantity_grams,
                    "2.000000",
                    "Omitted details must preserve existing metal quantity",
                );

                const nextPriceDate = wealthToday(
                    new Date(Date.now() + 86_400_000),
                );
                const laterPriceDate = wealthToday(
                    new Date(Date.now() + 172_800_000),
                );
                const nextQuoteId = await recordMetalPrice(
                    sql,
                    await reserve("XAU", nextPriceDate),
                    quote("XAU", 150, `${nextPriceDate}T04:00:00.000Z`),
                );
                assert.equal((await read(gold)).current_value, "300.00");
                assert.equal((await read(secondGold)).current_value, "1500.00");
                const dailyHistory = await history(gold);
                assert.deepEqual(dailyHistory.slice(0, 2), firstHistory);
                assert.equal(
                    dailyHistory.find((row) => row.date === nextPriceDate)
                        ?.metal_price_id,
                    nextQuoteId,
                );
                assert.equal(
                    dailyHistory.find((row) => row.date === nextPriceDate)
                        ?.quantity_grams,
                    "2.000000",
                );
                const currentGold = await read(gold);
                await recordMetalPrice(
                    sql,
                    await reserve("XAU", "2001-01-01"),
                    quote("XAU", 1, "2001-01-01T04:00:00.000Z"),
                );
                assert.deepEqual(
                    await read(gold),
                    currentGold,
                    "Late completion of an older request must not replace a newer quote",
                );
                assert.deepEqual(await history(gold), dailyHistory);
                const staleQuoteId = await recordMetalPrice(
                    sql,
                    await reserve("XAU", laterPriceDate),
                    quote("XAU", 1, "2001-01-01T18:00:00.000Z"),
                );
                assert.notEqual(
                    staleQuoteId,
                    nextQuoteId,
                    "Every provider response remains available as a separate observation",
                );
                assert.deepEqual(
                    await read(gold),
                    currentGold,
                    "A later request containing an older observation must retain the newest market value",
                );
                const laterHistory = await history(gold);
                assert.deepEqual(
                    laterHistory.slice(0, -1),
                    dailyHistory,
                    "Capturing an older observation must not alter past daily valuations",
                );
                assert.deepEqual(
                    { ...laterHistory.at(-1), id: undefined },
                    {
                        id: undefined,
                        date: laterPriceDate,
                        value: "300.00",
                        quantity_grams: "2.000000",
                        metal_price_id: nextQuoteId,
                    },
                    "The new reporting day must record the newest available observation and its provenance",
                );
                for (const [metal, id, price, expected] of [
                    ["XAG", silver, 2.5, "12.50"],
                    ["XPT", platinum, 80, "480.00"],
                ] as const) {
                    await recordMetalPrice(
                        sql,
                        await reserve(metal, "2001-01-02"),
                        quote(metal, price, "2001-01-02T04:00:00.000Z"),
                    );
                    assert.equal((await read(id)).current_value, expected);
                }
                const cachedHolding = await create({
                    ...asset("gold", 4),
                    currentValue: 1,
                });
                assert.equal(
                    (await read(cachedHolding)).current_value,
                    "600.00",
                    "New holdings use the latest shared cache immediately",
                );
                assert.equal(
                    (await read(cachedHolding)).metal_price_id,
                    nextQuoteId,
                );
                assert.equal(
                    (await history(cachedHolding))[0].quantity_grams,
                    "4.000000",
                );
                await assert.rejects(
                    () =>
                        run({
                            action: "asset.value",
                            id: gold,
                            kind: "other",
                            value: 1,
                            date: wealthToday(),
                        }),
                    /tracked automatically/,
                );
                for (const command of [
                    {
                        action: "asset.update",
                        id: gold,
                        asset: goldInput,
                        liabilityIds: [],
                    },
                    {
                        action: "asset.value",
                        id: gold,
                        kind: "other",
                        value: 1,
                        date: wealthToday(),
                    },
                    { action: "asset.archive", id: gold, kind: "other" },
                ])
                    await assert.rejects(
                        () => run(command, other),
                        /Record is unavailable/,
                    );
                await run({
                    action: "asset.value",
                    id: manual,
                    kind: "other",
                    value: 125,
                    date: wealthToday(),
                });
                assert.equal((await read(manual)).current_value, "125.00");
                assert.equal((await read(manual)).metal_price_id, null);
                assert.ok(
                    (await history(manual)).every(
                        (row) =>
                            row.metal_price_id === null &&
                            row.quantity_grams === null,
                    ),
                );
                // A changed default must neither lock an old holding out of edits
                // nor turn a numeric purchase price into a different currency.
                await sql`update stash.instance_config set currency='USD' where singleton`;
                await run({
                    action: "asset.update",
                    id: cachedHolding,
                    asset: {
                        ...asset("gold", 5),
                        name: "Retained NZD holding",
                    },
                    liabilityIds: [],
                });
                const [retained] = await sql<
                    {
                        currency: string;
                        purchase_value: string;
                        current_value: string;
                        quote_currency: string;
                    }[]
                >`
                    select a.currency,a.purchase_value,a.current_value,p.currency as quote_currency
                    from stash.other_asset a join stash.precious_metal_price p on p.id=a.metal_price_id
                    where a.id=${cachedHolding}`;
                assert.deepEqual(retained, {
                    currency: "NZD",
                    purchase_value: "75.00",
                    current_value: "750.00",
                    quote_currency: "NZD",
                });
                await assert.rejects(
                    () =>
                        run({
                            action: "asset.update",
                            id: cachedHolding,
                            asset: { ...asset("gold", 5), currency: "USD" },
                            liabilityIds: [],
                        }),
                    /Recorded values and currency cannot change/,
                );
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        const [{ count: users }] = await db<{ count: number }[]>`
            select count(*)::int as count from stash."user" where id in (${user},${other})`;
        assert.equal(users, 0);
        const [{ count: requests }] = await db<{ count: number }[]>`
            select count(*)::int as count from stash.precious_metal_request where id in ${db(requestIds)}`;
        assert.equal(requests, 0);
        const [{ currency }] = await db<{ currency: string }[]>`
            select currency from stash.instance_config where singleton`;
        assert.equal(currency, originalCurrency);
        console.log(
            "Metal schemas, daily/monthly quota, request identity, complete quote persistence, shared holding values, quantity history, stale quotes, archive/currency exclusions, ownership and manual asset compatibility passed. All fixtures rolled back.",
        );
    } finally {
        await db.end({ timeout: 1 });
    }
}

main().catch((error) => {
    console.error(
        error instanceof assert.AssertionError
            ? error.message
            : {
                  name: error?.name,
                  code: error?.code ?? "unknown",
                  message: error?.message ?? "Verification failed",
              },
    );
    process.exitCode = 1;
});
