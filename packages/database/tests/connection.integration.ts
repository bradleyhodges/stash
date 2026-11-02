import assert from "node:assert/strict";
import { test } from "node:test";

import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { jsonb, pgSchema } from "drizzle-orm/pg-core";

import { getDatabase } from "../drizzle/client";
import { queryOne } from "../drizzle/query";
import {
    closeDatabase,
    inTransaction,
    transactionClient,
} from "../transaction";

config({ path: ".env", quiet: true });
const jsonProbe = pgSchema("pg_temp").table("stash_json_probe", {
    value: jsonb(),
});
test("shared database preserves decimals and dates, bounds queries, and rolls failed work back", async () => {
    try {
        const db = getDatabase();
        assert.equal(db.$client, transactionClient());
        const rows = await db.execute<{
            amount: string;
            day: string;
            timeout: string;
        }>(
            sql`select 123456789012345678.123456::numeric as amount, date '2026-10-22' as day, current_setting('statement_timeout') as timeout`,
        );
        assert.equal(rows[0]?.amount, "123456789012345678.123456");
        assert.equal(rows[0]?.day, "2026-10-22");
        assert.notEqual(rows[0]?.timeout, "0");
        const tagged = transactionClient();
        for (const value of [{ nested: [1, "two"] }, "text", null]) {
            const raw =
                await tagged`select ${tagged.json(value)}::jsonb as value`;
            assert.deepEqual(raw[0]?.value, value);
        }
        const jsonValue = { nested: [1, "two"] };
        const native = await queryOne<{ value: unknown }>(
            db,
            sql`select ${sql.param(jsonValue)}::jsonb as value`,
        );
        assert.deepEqual(native?.value, jsonValue);
        await db.transaction(async (transaction) => {
            await transaction.execute(
                sql`create temporary table stash_json_probe (value jsonb) on commit drop`,
            );
            await transaction.insert(jsonProbe).values({ value: jsonValue });
            const stored = await transaction.select().from(jsonProbe);
            assert.deepEqual(stored[0]?.value, jsonValue);
        });
        await assert.rejects(
            inTransaction(async (tx) => {
                await tx`create temporary table stash_rollback_probe (value integer) on commit drop`;
                await tx`insert into stash_rollback_probe values (1)`;
                throw new Error("rollback probe");
            }),
            /rollback probe/,
        );
        const result =
            await transactionClient()`select to_regclass('pg_temp.stash_rollback_probe') as probe`;
        assert.equal(result[0]?.probe, null);
    } finally {
        await closeDatabase();
    }
});
