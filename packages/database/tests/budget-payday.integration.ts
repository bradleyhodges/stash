import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import { writeBudgetPlanInTransaction } from "../budget/write";
import {
    inTransaction,
    type Transaction,
    transactionClient,
} from "../transaction";

/** Verifies that payday preferences are validated and persisted without changing draft revisions. */
const main = async (): Promise<void> => {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");

    const rollback = Symbol("rollback");
    let verified = false;
    try {
        await inTransaction(async (sql) => {
            const [installed] = await sql<
                { installed: boolean }[]
            >`select exists (
                select 1 from information_schema.columns
                where table_schema='stash' and table_name='budget_editor_state'
                    and column_name='payday_source'
            ) as installed`;
            assert.ok(
                installed?.installed,
                "Apply the database migrations before exercising payday preferences",
            );

            const user = randomUUID();
            const other = randomUUID();
            for (const id of [user, other])
                await sql`insert into stash."user"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
            const [income] = await sql<
                { id: string }[]
            >`insert into stash.budget("user",name,direction,amount,frequency,next_due,currency) values(${user},'Fixture income','income',1000,'month','2026-10-01','AUD') returning id`;
            const [expense] = await sql<
                { id: string }[]
            >`insert into stash.budget("user",name,direction,amount,frequency,next_due,currency) values(${user},'Fixture bill','expense',100,'month','2026-10-01','AUD') returning id`;
            const save = (
                tx: Transaction,
                fields: Record<string, unknown>,
                owner = user,
                requestId = randomUUID(),
            ) =>
                writeBudgetPlanInTransaction(
                    tx,
                    owner,
                    budgetPlanCommandSchema.parse({
                        action: "preferences.save",
                        requestId,
                        ...fields,
                    }),
                );
            await save(sql, { showCents: false });
            const read = async () =>
                (
                    await sql<
                        {
                            payday_source: string;
                            show_cents: boolean;
                            revision: string;
                        }[]
                    >`select payday_source,show_cents,revision from stash.budget_editor_state where "user"=${user}`
                )[0];
            const before = await read();
            assert.equal(before.payday_source, "all:fortnight");
            const requestId = randomUUID();
            const result = await save(
                sql,
                { paydaySource: "all:month" },
                user,
                requestId,
            );
            assert.deepEqual(
                await save(sql, { paydaySource: "all:month" }, user, requestId),
                result,
            );
            assert.deepEqual(await read(), {
                ...before,
                payday_source: "all:month",
            });
            await save(sql, { paydaySource: `budget:${income.id}` });
            await save(sql, { showCategoryTotals: true });
            assert.equal((await read()).payday_source, `budget:${income.id}`);
            await assert.rejects(
                () =>
                    sql.savepoint((tx) =>
                        save(
                            tx,
                            { paydaySource: `budget:${income.id}` },
                            other,
                        ),
                    ),
                /no longer available/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint((tx) =>
                        save(tx, { paydaySource: `budget:${expense.id}` }),
                    ),
                /AUD income source/,
            );
            await sql`update stash.budget set currency='USD' where id=${income.id}`;
            await assert.rejects(
                () =>
                    sql.savepoint((tx) =>
                        save(tx, { paydaySource: `budget:${income.id}` }),
                    ),
                /AUD income source/,
            );
            await sql`update stash.budget set deleted_at=now() where id=${income.id}`;
            await assert.rejects(
                () =>
                    sql.savepoint((tx) =>
                        save(tx, { paydaySource: `budget:${income.id}` }),
                    ),
                /no longer available/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(
                        (tx) =>
                            tx`update stash.budget_editor_state set payday_source='all:week' where "user"=${user}`,
                    ),
                /budget_editor_payday_source_check/,
            );
            const afterSourceChanges = await read();
            await save(sql, { paydaySource: "all:fortnight" });
            assert.deepEqual(await read(), {
                ...afterSourceChanges,
                payday_source: "all:fortnight",
            });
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
        "Verified payday preference defaults, persistence, partial updates, idempotence, unchanged draft revision, ownership and source constraints; fixtures rolled back.",
    );
};

void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
