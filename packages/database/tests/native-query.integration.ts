import assert from "node:assert/strict";
import { after, test } from "node:test";

import { config } from "dotenv";

import { getDatabase } from "../drizzle/client";
import { queryDtoPage, queryOne, queryRows, sql } from "../drizzle/query";
import { closeDatabase } from "../transaction";

config({ path: ".env", quiet: true });
after(closeDatabase);

test("JSON DTO pagination retains exact totals beyond the last page", async () => {
    const db = getDatabase();
    const source = sql`select n, 12.34::numeric as amount, date '2026-10-22' as day from generate_series(1,3) n order by n`;
    const result = await queryDtoPage<{
        n: number;
        amount: number;
        day: string;
    }>(db, source, { offset: 0, limit: 1, count: true });
    assert.deepEqual(result.data, [{ n: 1, amount: 12.34, day: "2026-10-22" }]);
    assert.equal(result.count, 3);
    const beyond = await queryDtoPage(db, source, {
        offset: 30,
        limit: 1,
        count: true,
    });
    assert.deepEqual(beyond.data, []);
    assert.equal(beyond.count, 3);
    assert.throws(() => queryDtoPage(db, source, { limit: 0 }), /invalid_page/);
});

test("array and hostile string parameters stay data and singleton queries reject duplicates", async () => {
    const db = getDatabase();
    const value = "'; select pg_sleep(20); --";
    const result = await queryOne<{ value: string }>(
        db,
        sql`select ${value}::text as value where ${value}::text=any(${sql.param([value])}::text[])`,
    );
    assert.equal(result?.value, value);
    assert.equal(await queryOne(db, sql`select 1 where false`), null);
    await assert.rejects(
        queryOne(db, sql`select n from generate_series(1,2) n`),
        /expected_unique_row/,
    );
});

test("aborted queries cancel PostgreSQL work and release the pool", async () => {
    const db = getDatabase();
    const started = Date.now();
    await assert.rejects(
        queryRows(db, sql`select pg_sleep(5)`, AbortSignal.timeout(50)),
    );
    assert.ok(Date.now() - started < 3000);
    assert.deepEqual(await queryOne(db, sql`select 1 as ready`), { ready: 1 });
});
