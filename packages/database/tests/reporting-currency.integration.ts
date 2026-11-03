import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, test } from "node:test";

import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import { createPublicId, fromPublicId } from "@repo/shared/records/identifiers";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import { DEFAULT_PLANNING_SETTINGS } from "@repo/shared/wealth/types";
import { writeBudgetPlanInTransaction } from "../budget/write";
import { connectionSettings } from "../connection-settings";
import { readReportingCurrencyInTransaction } from "../instance-config/currency";
import { closeDatabase, inTransaction, type Transaction } from "../transaction";
import { snapshotDetailsSchema } from "../wealth/snapshot-details";
import { captureSnapshot } from "../wealth/snapshots";
import { writeWealthInTransaction } from "../wealth/write";

const currencies = ["AUD", "NZD", "USD"] as const;
const originalCurrency = process.env.STASH_CURRENCY;

after(closeDatabase);
afterEach(() => {
    if (originalCurrency === undefined) delete process.env.STASH_CURRENCY;
    else process.env.STASH_CURRENCY = originalCurrency;
});

/** Exercise production commands against local PostgreSQL, rolling back every fixture and request. */
const withOwner = async (
    work: (sql: Transaction, user: string) => Promise<void>,
): Promise<void> => {
    assert.ok(
        ["localhost", "127.0.0.1", "[::1]"].includes(
            new URL(connectionSettings().url).hostname,
        ),
        "Only local PostgreSQL is allowed",
    );
    const rollback = new Error("rollback_currency_fixture");
    let verified = false;
    await assert.rejects(
        inTransaction(async (sql) => {
            const user = `currency-${randomUUID()}`;
            await sql`insert into stash."user"(id,email,username) values(${user},${`${user}@example.invalid`},${user})`;
            await work(sql, user);
            verified = true;
            throw rollback;
        }),
        (error) => error === rollback,
    );
    assert.ok(verified);
};

test("planning settings preserve separate currencies and legacy retry bodies", async () => {
    await withOwner(async (sql, user) => {
        const { currency: _currency, ...legacySettings } =
            DEFAULT_PLANNING_SETTINGS;
        const legacy = wealthCommandSchema.parse({
            action: "planning.save",
            requestId: randomUUID(),
            settings: { ...legacySettings, annualIncome: 45000 },
        });
        assert.equal(legacy.action, "planning.save");
        assert.equal(
            "currency" in
                (legacy as Extract<typeof legacy, { action: "planning.save" }>)
                    .settings,
            false,
        );
        process.env.STASH_CURRENCY = "NZD";
        const first = await writeWealthInTransaction(sql, user, legacy);
        process.env.STASH_CURRENCY = "USD";
        assert.deepEqual(
            await writeWealthInTransaction(sql, user, legacy),
            first,
        );
        for (const [index, currency] of currencies.entries()) {
            const command = wealthCommandSchema.parse({
                action: "planning.save",
                requestId: randomUUID(),
                settings: {
                    ...DEFAULT_PLANNING_SETTINGS,
                    currency,
                    annualIncome: (index + 1) * 60000,
                },
            });
            await writeWealthInTransaction(sql, user, command);
        }
        const rows = await sql<
            { currency: string; income: number }[]
        >`select currency,annual_income::int as income from stash.wealth_planning where "user"=${user} order by currency`;
        assert.deepEqual(
            [...rows],
            [
                { currency: "AUD", income: 60000 },
                { currency: "NZD", income: 120000 },
                { currency: "USD", income: 180000 },
            ],
        );
        const [ledger] = await sql<
            { count: number }[]
        >`select count(*)::int as count from stash.wealth_request where "user"=${user}`;
        assert.equal(ledger.count, 4);
    });
});

test("allocations validate matching accounts and goals without relabelling old amounts", async () => {
    await withOwner(async (sql, user) => {
        const [connection] = await sql<
            { id: string }[]
        >`insert into stash.user_redbark("user",remote_id) values(${user},${randomUUID()}) returning id`;
        const sources = new Map<
            string,
            { account: string; goal: string; budget: string }
        >();
        for (const currency of currencies) {
            const [account] = await sql<
                { id: string }[]
            >`insert into stash.redbark_account("user",user_redbark_id,remote_id,name,currency) values(${user},${connection.id},${randomUUID()},'Fixture account',${currency.toLowerCase()}) returning id`;
            const [goal] = await sql<
                { id: string }[]
            >`insert into stash.wealth_goal("user",name,currency,target_amount,saved_amount) values(${user},'Fixture goal',${currency},10000,0) returning id`;
            const [budget] = await sql<
                { id: string }[]
            >`insert into stash.budget("user",name,direction,currency,amount,frequency,next_due) values(${user},'Fixture income','income',${currency},4000,'month','2026-11-01') returning id`;
            sources.set(currency, {
                account: account.id,
                goal: goal.id,
                budget: budget.id,
            });
        }
        const command = (currency?: string) => {
            const source = sources.get(currency ?? "AUD");
            assert.ok(source);
            return budgetPlanCommandSchema.parse({
                action: "allocation.save",
                requestId: randomUUID(),
                allocation: {
                    id: fromPublicId(
                        "allocation",
                        createPublicId("allocation"),
                    ),
                    name: "Emergency fund",
                    preset: "emergency_fund",
                    mode: "remainder",
                    amount: 0,
                    accountId: source.account,
                    goalId: source.goal,
                    enabled: true,
                    ...(currency ? { currency } : {}),
                },
            });
        };
        process.env.STASH_CURRENCY = "USD";
        const legacy = command();
        assert.equal(legacy.action, "allocation.save");
        if (legacy.action !== "allocation.save")
            throw new Error("Invalid fixture");
        assert.equal("currency" in legacy.allocation, false);
        const first = await writeBudgetPlanInTransaction(sql, user, legacy);
        for (const currency of ["NZD", "USD"])
            await writeBudgetPlanInTransaction(sql, user, command(currency));
        process.env.STASH_CURRENCY = "NZD";
        assert.deepEqual(
            await writeBudgetPlanInTransaction(sql, user, legacy),
            first,
        );
        const rows = await sql<
            { currency: string }[]
        >`select currency from stash.budget_allocation where "user"=${user} order by currency`;
        assert.deepEqual(
            rows.map((row) => row.currency),
            currencies,
        );

        // Neither a changed default nor an explicit relabelling may reinterpret a persisted amount.
        await assert.rejects(
            writeBudgetPlanInTransaction(sql, user, {
                ...legacy,
                requestId: randomUUID(),
                allocation: { ...legacy.allocation, currency: "NZD" },
            }),
            /Create a new allocation/,
        );
        for (const currency of ["NZD", "USD"]) {
            const source = sources.get(currency);
            assert.ok(source);
            await assert.rejects(
                writeBudgetPlanInTransaction(sql, user, {
                    ...legacy,
                    requestId: randomUUID(),
                    allocation: {
                        ...legacy.allocation,
                        accountId: source.account,
                    },
                }),
                /same currency/,
            );
            await assert.rejects(
                writeBudgetPlanInTransaction(sql, user, {
                    ...legacy,
                    requestId: randomUUID(),
                    allocation: { ...legacy.allocation, goalId: source.goal },
                }),
                /active goal in AUD/,
            );
        }
        const other = `currency-other-${randomUUID()}`;
        await sql`insert into stash."user"(id,email,username) values(${other},${`${other}@example.invalid`},${other})`;
        await assert.rejects(
            writeBudgetPlanInTransaction(sql, other, {
                ...legacy,
                requestId: randomUUID(),
            }),
            /Allocation is unavailable/,
        );
        for (const currency of currencies) {
            process.env.STASH_CURRENCY = currency;
            const source = sources.get(currency);
            assert.ok(source);
            await writeBudgetPlanInTransaction(
                sql,
                user,
                budgetPlanCommandSchema.parse({
                    action: "preferences.save",
                    requestId: randomUUID(),
                    paydaySource: `budget:${source.budget}`,
                }),
            );
            const foreignCurrency = currencies.find(
                (code) => code !== currency,
            );
            const foreign = sources.get(foreignCurrency ?? "");
            assert.ok(foreign);
            await assert.rejects(
                writeBudgetPlanInTransaction(
                    sql,
                    user,
                    budgetPlanCommandSchema.parse({
                        action: "preferences.save",
                        requestId: randomUUID(),
                        paydaySource: `budget:${foreign.budget}`,
                    }),
                ),
                /income source/,
            );
        }
    });
});

test("snapshots preserve same-day currencies, monthly detail upgrades and environment precedence", async () => {
    await withOwner(async (sql, user) => {
        delete process.env.STASH_CURRENCY;
        const [stored] = await sql<
            { currency: string }[]
        >`select currency from stash.instance_config where singleton`;
        assert.equal(
            await readReportingCurrencyInTransaction(sql),
            stored.currency,
        );
        const [connection] = await sql<
            { id: string }[]
        >`insert into stash.user_redbark("user",remote_id) values(${user},${randomUUID()}) returning id`;
        const now = new Date("2026-11-01T02:00:00Z");
        for (const [index, currency] of currencies.entries()) {
            const [account] = await sql<
                { id: string }[]
            >`insert into stash.redbark_account("user",user_redbark_id,remote_id,name,type,currency) values(${user},${connection.id},${randomUUID()},'Fixture account','SAVINGS',${currency}) returning id`;
            await sql`insert into stash.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at) values(${connection.id},${account.id},${sql.json({ currency: currency.toLowerCase(), current: { amount: (index + 1) * 10000 }, freshness: "fresh" })},${now.toISOString()},${now.toISOString()})`;
        }
        for (const [index, currency] of currencies.entries()) {
            process.env.STASH_CURRENCY = currency;
            const manual = await captureSnapshot(sql, user, "2026-11-01", {
                now,
            });
            const monthly = await captureSnapshot(sql, user, "2026-11-01", {
                now,
                automatic: true,
            });
            assert.equal(monthly, manual);
            assert.equal(
                await captureSnapshot(sql, user, "2026-11-01", {
                    now,
                    automatic: true,
                }),
                monthly,
            );
            const [row] = await sql<
                {
                    currency: string;
                    assets: number;
                    capture_kind: string;
                    details: unknown;
                }[]
            >`select currency,assets::float8 as assets,capture_kind,details from stash.wealth_snapshot where id=${monthly}`;
            assert.equal(row.currency, currency);
            assert.equal(row.assets, (index + 1) * 100);
            assert.equal(row.capture_kind, "monthly");
            const details = snapshotDetailsSchema.parse(row.details);
            assert.deepEqual(
                details.accounts
                    .filter((account) => account.includedInTotals)
                    .map((account) => account.currency),
                [currency],
            );
        }
        const rows = await sql<
            { currency: string }[]
        >`select currency from stash.wealth_snapshot where "user"=${user} order by currency`;
        assert.deepEqual(
            rows.map((row) => row.currency),
            currencies,
        );
        process.env.STASH_CURRENCY = "";
        await assert.rejects(
            readReportingCurrencyInTransaction(sql),
            /unavailable or invalid/,
        );
    });
});
