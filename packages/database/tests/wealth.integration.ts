/** Live-database verification: all fixtures and mutations roll back, including failures. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { inTransaction, transactionClient } from "../transaction";
import { readWealth } from "../wealth/read";
import { wealthToday } from "../wealth/snapshots";
import type { WealthCommand } from "../wealth/types";
import { writeWealthInTransaction } from "../wealth/write";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    try {
        const users = await db<
            { id: string }[]
        >`select id from public."User" order by id limit 10`;
        for (const { id } of users) {
            const direct = await readWealth(id);
            const [legacy] = await db<
                { state: Awaited<ReturnType<typeof readWealth>> }[]
            >`select public.wealth_state(${id},1,100) as state`;
            const normalized = {
                ...direct,
                accounts: direct.accounts.map(({ institutionLogo, ...a }) => a),
                assets: direct.assets.map(({ vehicle, property, ...a }) => a),
            };
            assert.deepEqual(
                normalized,
                legacy.state,
                "Direct queries must preserve the existing wealth response",
            );
        }
        let verified = false;
        const rollback = Symbol("rollback fixtures");
        try {
            await inTransaction(async (sql) => {
                const user = `test-wealth-${randomUUID()}`,
                    other = `test-wealth-${randomUUID()}`;
                for (const id of [user, other])
                    await sql`insert into public."User"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
                const run = (
                    c: Omit<WealthCommand, "requestId"> | WealthCommand,
                ) =>
                    writeWealthInTransaction(sql, user, {
                        ...c,
                        requestId:
                            "requestId" in c ? c.requestId : randomUUID(),
                    } as WealthCommand);
                const liability = {
                    name: "Fixture loan",
                    type: "personal" as const,
                    currency: "AUD",
                    startBalance: 100,
                    currentBalance: 100,
                    interestRate: 0,
                    minimumPayment: 10,
                    frequency: "month" as const,
                    linkedAccountId: null,
                    balanceSource: "manual" as const,
                };
                const create = {
                    action: "liability.create",
                    liability,
                    requestId: randomUUID(),
                } as const;
                const first = await run(create);
                assert.deepEqual(
                    await run(create),
                    first,
                    "Retry must return the original result",
                );
                await assert.rejects(
                    () =>
                        run({
                            ...create,
                            liability: { ...liability, name: "Different" },
                        }),
                    /Request key/,
                );
                const payment = {
                    action: "liability.payment",
                    id: first.id,
                    principal: 33.33,
                    interest: 1.11,
                    fees: 0,
                    date: "2026-10-01",
                } as const;
                await run(payment);
                const [balance] = await sql<
                    { balance: string }[]
                >`select current_balance as balance from public.liability where id=${first.id}`;
                assert.equal(balance.balance, "66.67");
                await assert.rejects(
                    () => run({ ...payment, principal: 100 }),
                    /Principal exceeds/,
                );
                await assert.rejects(
                    () =>
                        writeWealthInTransaction(sql, other, {
                            ...payment,
                            requestId: randomUUID(),
                        }),
                    /Record is unavailable/,
                );
                await assert.rejects(
                    () => run({ ...payment, date: "2026-09-01" }),
                    /Payment date/,
                );
                await assert.rejects(
                    () =>
                        run({
                            action: "liability.update",
                            id: first.id,
                            liability,
                        }),
                    /Balances and currency/,
                );
                const asset = await run({
                    action: "asset.create",
                    asset: {
                        kind: "property",
                        name: "Fixture home",
                        currency: "AUD",
                        purchaseValue: 1000,
                        currentValue: 1500,
                        valuationDate: "2026-10-01",
                        isPrimaryResidence: true,
                    },
                    finance: { mode: "existing", liabilityIds: [first.id] },
                } as WealthCommand);
                await assert.rejects(
                    () =>
                        sql.savepoint((savepoint) =>
                            writeWealthInTransaction(savepoint, user, {
                                action: "asset.create",
                                requestId: randomUUID(),
                                asset: {
                                    kind: "property",
                                    name: "Rollback fixture",
                                    currency: "USD",
                                    purchaseValue: 1000,
                                    currentValue: 1000,
                                    valuationDate: "2026-10-01",
                                    isPrimaryResidence: false,
                                },
                                finance: {
                                    mode: "new",
                                    liability: {
                                        ...liability,
                                        name: "Must roll back",
                                    },
                                },
                            }),
                        ),
                    /Linked record is unavailable/,
                );
                const [{ count: orphanLoans }] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from public.liability where "user"=${user} and name='Must roll back'`;
                assert.equal(
                    orphanLoans,
                    0,
                    "Failed asset creation must roll back its inline loan",
                );
                await assert.rejects(
                    () => run({ action: "liability.archive", id: first.id }),
                    /Unlink/,
                );
                await assert.rejects(
                    () =>
                        run({
                            action: "asset.value",
                            id: asset.id,
                            kind: "property",
                            value: 1600,
                            date: "2026-09-01",
                        }),
                    /Valuation date/,
                );
                await run({
                    action: "asset.value",
                    id: asset.id,
                    kind: "property",
                    value: 1600,
                    date: "2026-10-02",
                } as WealthCommand);
                const trade = {
                    action: "investment.trade",
                    symbol: "FIX",
                    name: "Fixture investment",
                    type: "share",
                    currency: "AUD",
                    side: "buy",
                    units: 0.12345678,
                    price: 10,
                    fees: 1,
                    date: "2026-10-01",
                } as const;
                await run(trade);
                await assert.rejects(
                    () => run({ ...trade, side: "sell", units: 0.12345679 }),
                    /Sale exceeds/,
                );
                await run({ ...trade, side: "sell" });
                const [position] = await sql<
                    { units: string }[]
                >`select units from public.holding where "user"=${user}`;
                assert.equal(position.units, "0.00000000");
                await run({
                    action: "super.create",
                    account: {
                        name: "Fixture super",
                        currency: "AUD",
                        balance: 500,
                        balanceDate: "2026-10-01",
                    },
                } as WealthCommand);
                const snapshot = await run({
                    action: "snapshot.create",
                    date: wealthToday(),
                });
                const [saved] = await sql<
                    { assets: string; liabilities: string; super: string }[]
                >`select assets,liabilities,super from public.wealth_snapshot where id=${snapshot.id}`;
                assert.equal(saved.assets, "1600.00");
                assert.equal(saved.liabilities, "66.67");
                assert.equal(saved.super, "500.00");
                verified = true;
                throw rollback;
            });
        } catch (e) {
            if (e !== rollback) throw e;
        }
        assert.ok(verified);
        const [{ count }] = await db<
            { count: number }[]
        >`select count(*)::int as count from public."User" where id like 'test-wealth-%'`;
        assert.equal(count, 0, "Fixture transaction must fully roll back");
        console.log(
            `Verified cached read parity for ${users.length} owner(s), ownership, idempotency, payment precision, chronological guards, linked assets, trade precision and snapshot persistence; all fixtures rolled back.`,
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
