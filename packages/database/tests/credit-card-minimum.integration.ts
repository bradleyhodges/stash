import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import { inTransaction, transactionClient } from "../transaction";
import type { Tables } from "../types/supabase";
import { liabilityDto } from "../wealth/read";
import { writeWealthInTransaction } from "../wealth/write";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const rollback = Symbol("rollback");
    let verified = false;
    try {
        await inTransaction(async (sql) => {
            const [installed] = await sql<
                { installed: boolean }[]
            >`select exists(select 1 from information_schema.columns where table_schema='public' and table_name='liability' and column_name='credit_minimum_percentage') as installed`;
            if (!installed.installed)
                await sql.unsafe(
                    await readFile(
                        "../setup/supabase/migrations/20261014011741_credit_card_minimum_repayments.sql",
                        "utf8",
                    ),
                );
            const user = randomUUID(),
                other = randomUUID();
            for (const id of [user, other])
                await sql`insert into stash."user"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
            const liability = {
                name: "Fixture card",
                type: "credit",
                currency: "AUD",
                startBalance: 20000,
                currentBalance: 10000,
                interestRate: 20,
                minimumPayment: 999,
                frequency: "week",
                linkedAccountId: null,
                balanceSource: "manual",
            };
            const command = wealthCommandSchema.parse({
                action: "liability.create",
                liability,
                requestId: randomUUID(),
            });
            const created = await writeWealthInTransaction(sql, user, command);
            assert.deepEqual(
                await writeWealthInTransaction(sql, user, command),
                created,
            );
            const read = async () =>
                (
                    await sql<
                        { row: Tables<"liability"> }[]
                    >`select to_jsonb(l) as row from stash.liability l where id=${created.id} and "user"=${user}`
                )[0].row;
            const stored = await read();
            assert.equal(stored.credit_minimum_percentage, 3);
            assert.equal(stored.credit_minimum_floor, 40);
            assert.equal(stored.wealth_frequency, "month");
            assert.equal(liabilityDto(stored, []).minimumPayment, 300);
            const bankId = "01M4QMYT73B7FANB0FQAXJ26CM";
            const bankCard = {
                ...stored,
                linked_account: bankId,
                balance_source: "bank",
            };
            const bank = {
                id: bankId,
                name: "Card account",
                type: "credit-card",
                currency: "AUD",
                balance: -1000,
                number: null,
                institution: null,
                freshness: "fresh",
                observedAt: "2026-10-14T00:00:00Z",
                loanTerms: {
                    minimumPayment: 999,
                    frequency: "week" as const,
                    observedAt: null,
                },
            };
            assert.equal(liabilityDto(bankCard, [bank]).minimumPayment, 40);
            assert.equal(
                liabilityDto(bankCard, [{ ...bank, balance: -20 }])
                    .minimumPayment,
                20,
            );
            assert.equal(
                liabilityDto(bankCard, [{ ...bank, balance: 100 }])
                    .minimumPayment,
                0,
            );
            assert.equal(
                liabilityDto(bankCard, [{ ...bank, balance: null }])
                    .effectiveBalance,
                null,
            );
            const update = (input: Record<string, unknown>, owner = user) =>
                writeWealthInTransaction(
                    sql,
                    owner,
                    wealthCommandSchema.parse({
                        action: "liability.update",
                        id: created.id,
                        requestId: randomUUID(),
                        liability: { ...liability, ...input },
                    }),
                );
            await update({
                creditMinimumPercentage: 4.5,
                creditMinimumFloor: null,
            });
            assert.equal(liabilityDto(await read(), []).minimumPayment, 450);
            await update({ currentBalance: 100 });
            assert.equal((await read()).credit_minimum_floor, null);
            assert.equal(liabilityDto(await read(), []).minimumPayment, 4.5);
            await assert.rejects(
                () => sql.savepoint(() => update({}, other)),
                /unavailable/i,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(
                        (tx) =>
                            tx`update stash.liability set credit_minimum_percentage=101 where id=${created.id}`,
                    ),
                /liability_credit_minimum_rule/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(
                        (tx) =>
                            tx`update stash.liability set wealth_frequency=null where id=${created.id}`,
                    ),
                /liability_credit_minimum_rule/,
            );
            await update({
                type: "personal",
                minimumPayment: 123,
                frequency: "fortnight",
            });
            const personal = await read();
            assert.equal(personal.credit_minimum_percentage, null);
            assert.equal(personal.credit_minimum_floor, null);
            assert.equal(liabilityDto(personal, []).minimumPayment, 123);
            assert.equal(liabilityDto(personal, []).frequency, "fortnight");
            verified = true;
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await transactionClient().end();
    }
    assert.ok(verified);
    console.log(
        "Verified card defaults, monthly cadence, balance-based minimums, optional floor, retry safety, ownership, constraints and debt-type changes; fixtures rolled back.",
    );
}
void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
