import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import { inTransaction, transactionClient } from "../transaction";
import { snapshotDetailsSchema } from "../wealth/snapshot-details";
import { captureSnapshot } from "../wealth/snapshots";
import { writeWealthInTransaction } from "../wealth/write";

/** Exercises monthly promotion and durable history on the migrated wealth schema. */
const main = async (): Promise<void> => {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");

    const rollback = Symbol("rollback");
    let verified = false;
    try {
        try {
            await inTransaction(async (sql) => {
                const installed = await sql<{ column_name: string }[]>`
                    select column_name from information_schema.columns
                    where table_schema = 'stash' and table_name = 'wealth_snapshot'
                        and column_name in ('capture_kind', 'details')
                    order by column_name`;
                assert.deepEqual(
                    installed.map((column) => column.column_name),
                    ["capture_kind", "details"],
                    "Apply the database migrations before running the wealth history fixture",
                );

                const user = randomUUID();
                const other = randomUUID();
                for (const owner of [user, other])
                    await sql`insert into stash."user"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
                const run = (command: Record<string, unknown>) =>
                    writeWealthInTransaction(
                        sql,
                        user,
                        wealthCommandSchema.parse({
                            ...command,
                            requestId: randomUUID(),
                        }),
                    );
                const asset = await run({
                    action: "asset.create",
                    asset: {
                        kind: "property",
                        name: "Fixture property",
                        currency: "AUD",
                        purchaseValue: 400000,
                        currentValue: 600000,
                        valuationDate: "2026-10-14",
                        isPrimaryResidence: true,
                    },
                    finance: { mode: "outright" },
                });
                await run({
                    action: "asset.create",
                    asset: {
                        kind: "vehicle",
                        name: "Fixture car",
                        currency: "AUD",
                        purchaseValue: 30000,
                        currentValue: 20000,
                        valuationDate: "2026-10-14",
                        isPrimaryResidence: false,
                    },
                    finance: { mode: "outright" },
                });
                await run({
                    action: "super.create",
                    account: {
                        name: "Fixture super",
                        currency: "AUD",
                        balance: 90000,
                        balanceDate: "2026-10-14",
                    },
                });
                await run({
                    action: "investment.trade",
                    symbol: "TEST",
                    name: "Fixture fund",
                    type: "etf",
                    currency: "AUD",
                    side: "buy",
                    units: 100,
                    price: 10,
                    fees: 0,
                    date: "2026-10-14",
                });
                const [connection] = await sql<
                    { id: string }[]
                >`insert into stash.user_redbark("user",remote_id) values(${user},${randomUUID()}) returning id`;
                const [account] = await sql<
                    { id: string }[]
                >`insert into stash.redbark_account("user",user_redbark_id,remote_id,name,currency,account_number) values(${user},${connection.id},${randomUUID()},'Fixture loan account','AUD','PRIVATE') returning id`;
                await sql`insert into stash.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at) values(${connection.id},${account.id},${sql.json({ currency: "AUD", current: { amount: -20000000 } })},'2026-10-31T18:00:00Z','2026-10-31T18:00:00Z')`;
                await sql`insert into stash.redbark_account_details(user_redbark_id,account_id,payload,observed_at,changed_at) values(${connection.id},${account.id},${sql.json({ lending_rate: "0.0575", loan_details: { minimum_instalment_amount: "1600", original_start_date: "2020-01-01", loan_end_date: "2050-01-01" } })},'2026-10-31T18:00:00Z','2026-10-31T18:00:00Z')`;
                await run({
                    action: "liability.create",
                    liability: {
                        name: "Fixture mortgage",
                        type: "mortgage",
                        currency: "AUD",
                        startBalance: 300000,
                        currentBalance: 250000,
                        interestRate: 6,
                        minimumPayment: 1600,
                        frequency: "month",
                        linkedAccountId: account.id,
                        balanceSource: "bank",
                        syncedFields: ["interestRate", "startDate", "endDate"],
                    },
                });
                const now = new Date("2026-10-31T16:15:00Z");
                const date = "2026-11-01";
                const first = await captureSnapshot(sql, user, date, {
                    automatic: true,
                    now,
                });
                const get = async () =>
                    (
                        await sql<
                            {
                                assets: string;
                                liabilities: string;
                                super: string;
                                net_worth: string;
                                capture_kind: string;
                                details: unknown;
                            }[]
                        >`select assets,liabilities,super,net_worth,capture_kind,details from stash.wealth_snapshot where id=${first} and "user"=${user}`
                    )[0];
                const saved = await get();
                assert.equal(saved.assets, "621000.00");
                assert.equal(saved.liabilities, "200000.00");
                assert.equal(saved.super, "90000.00");
                assert.equal(saved.net_worth, "511000.00");
                assert.equal(saved.capture_kind, "monthly");
                const details = snapshotDetailsSchema.parse(saved.details);
                assert.equal(details.assets.length, 2);
                assert.equal(details.holdings.length, 1);
                assert.equal(details.superAccounts.length, 1);
                assert.equal(details.liabilities[0].balance, 200000);
                assert.equal(details.liabilities[0].interestRate, 5.75);
                assert.equal(details.liabilities[0].endDate, "2050-01-01");
                assert.equal(details.accounts[0].includedInTotals, false);
                assert.ok(!JSON.stringify(details).includes("PRIVATE"));
                await sql`update stash.property set wealth_current_value=800000,name='Renamed property',deleted_at=now() where id=${asset.id}`;
                assert.equal(
                    await captureSnapshot(sql, user, date, {
                        automatic: true,
                        now,
                    }),
                    first,
                );
                assert.deepEqual(
                    await get(),
                    saved,
                    "Retries must retain the historical values and names",
                );
                const next = await captureSnapshot(sql, user, "2026-11-02", {
                    automatic: true,
                    now: new Date("2026-11-01T16:15:00Z"),
                });
                const [daily] =
                    await sql`select assets,net_worth,capture_kind,details from stash.wealth_snapshot where id=${next}`;
                assert.equal(daily.assets, "21000.00");
                assert.equal(daily.net_worth, "-89000.00");
                assert.equal(daily.capture_kind, "daily");
                assert.equal(daily.details, null);
                await assert.rejects(
                    () =>
                        captureSnapshot(sql, user, "2026-10-01", {
                            automatic: true,
                            now,
                        }),
                    /must use today/,
                );
                await captureSnapshot(sql, other, date, { now });
                const promoted = await captureSnapshot(sql, other, date, {
                    automatic: true,
                    now,
                });
                const [promotion] =
                    await sql`select capture_kind,details,net_worth from stash.wealth_snapshot where id=${promoted}`;
                assert.equal(promotion.capture_kind, "monthly");
                assert.equal(promotion.net_worth, "0.00");
                assert.equal(
                    snapshotDetailsSchema.parse(promotion.details).assets
                        .length,
                    0,
                );
                const [privateTable] = await sql<
                    {
                        rls: boolean;
                        public_select: boolean;
                        runtime_select: boolean;
                    }[]
                >`
                    select relrowsecurity as rls,
                        exists (
                            select 1
                            from aclexplode(coalesce(relacl, acldefault('r', relowner))) as permission
                            where permission.grantee = 0 and permission.privilege_type = 'SELECT'
                        ) as public_select,
                        has_table_privilege('stash_app', oid, 'SELECT') as runtime_select
                    from pg_class where oid = 'stash.wealth_snapshot'::regclass`;
                assert.deepEqual(privateTable, {
                    rls: true,
                    public_select: false,
                    runtime_select: true,
                });
                await assert.rejects(
                    () =>
                        sql.savepoint(
                            (tx) =>
                                tx`update stash.wealth_snapshot set capture_kind='monthly',details='{}'::jsonb where id=${next}`,
                        ),
                    /wealth_snapshot_monthly_details/,
                );
                verified = true;
                throw rollback;
            }, "repeatable read");
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        console.log(
            "Verified daily totals, first-day monthly detail, bank-synced rates, immutable retries, archival history, promotion, date bounds and private access; all fixtures rolled back.",
        );
    } finally {
        await transactionClient().end({ timeout: 1 });
    }
};
main().catch((error) => {
    console.error(
        error instanceof Error ? error.message : "History verification failed",
    );
    process.exitCode = 1;
});
