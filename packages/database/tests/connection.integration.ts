import assert from "node:assert/strict";
import { test } from "node:test";

import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { date, jsonb, numeric, pgSchema } from "drizzle-orm/pg-core";

import { getDatabase } from "../drizzle/client";
import { queryOne } from "../drizzle/query";
import {
    closeDatabase,
    inTransaction,
    transactionClient,
} from "../transaction";

config({ path: ".env", quiet: true });
const codecProbe = pgSchema("pg_temp").table("stash_codec_probe", {
    value: jsonb(),
    dates: date({ mode: "string" }).array(),
    amounts: numeric().array(),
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
                sql`create temporary table stash_codec_probe (value jsonb, dates date[], amounts numeric[]) on commit drop`,
            );
            // Drizzle formats typed arrays before handing them to the same pool used by budget writes.
            const record = {
                value: jsonValue,
                dates: ["2028-02-29", "2028-03-01"],
                amounts: ["18.18", "0.10"],
            };
            await transaction.insert(codecProbe).values(record);
            const stored = await transaction.select().from(codecProbe);
            assert.deepEqual(stored[0], record);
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
