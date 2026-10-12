/** Nickname writes and provider refreshes use disposable, rollback-only fixtures. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { inTransaction, transactionClient } from "../transaction";
import { wealthCommandSchema } from "../wealth/schemas";
import { writeWealthInTransaction } from "../wealth/write";

function command(
    id: string,
    nickname: string | null,
    requestId = randomUUID(),
) {
    const parsed = wealthCommandSchema.parse({
        action: "account.nickname",
        id,
        nickname,
        requestId,
    });
    assert.equal(parsed.action, "account.nickname");
    if (parsed.action !== "account.nickname") throw new Error("Wrong command");
    return parsed;
}

async function main() {
    const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
    const parsed = command(id, " \tHoliday fund\u00a0");
    assert.equal(parsed.action, "account.nickname");
    if (parsed.action !== "account.nickname") throw new Error("Wrong command");
    assert.equal(parsed.nickname, "Holiday fund");
    for (const nickname of ["", " \t\n\u00a0", null]) {
        const cleared = command(id, nickname);
        assert.equal(cleared.action, "account.nickname");
        if (cleared.action !== "account.nickname")
            throw new Error("Wrong command");
        assert.equal(cleared.nickname, null);
    }
    for (const nickname of ["a".repeat(80), "😀".repeat(40)]) {
        assert.doesNotThrow(() => command(id, nickname));
    }
    for (const value of [
        { nickname: "a".repeat(81) },
        { nickname: "😀".repeat(41) },
        { nickname: 1 },
        { nickname: undefined },
        { id: "" },
        { name: "Provider override" },
    ]) {
        assert.equal(
            wealthCommandSchema.safeParse({ ...parsed, ...value }).success,
            false,
        );
    }

    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    const rollback = Symbol("rollback account nickname fixtures");
    const user = `test-account-nickname-${randomUUID()}`;
    const other = `test-account-nickname-${randomUUID()}`;
    let verified = false;
    try {
        try {
            await inTransaction(async (sql) => {
                const connections = new Map<string, string>();
                const sources = new Map<string, string>();
                const remoteAccounts = new Map<string, string>();
                for (const owner of [user, other]) {
                    await sql`insert into public."User"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
                    const source = randomUUID();
                    const [connection] = await sql<{ id: string }[]>`
                        insert into public.user_redbark("user",remote_id) values(${owner},${source}) returning id`;
                    assert.ok(connection);
                    connections.set(owner, connection.id);
                    sources.set(owner, source);
                }
                const account = async (owner = user, deleted = false) => {
                    const remoteId = randomUUID();
                    const connection = connections.get(owner);
                    assert.ok(connection);
                    const [row] = await sql<
                        { id: string }[]
                    >`insert into public.redbark_account(remote_id,"user",user_redbark_id,name,currency,deleted_at,observed_at,changed_at)
                        values(${remoteId},${owner},${connection},'Everyday account','AUD',${deleted ? "2026-10-01" : null},'2026-10-01T00:00:00Z','2026-10-01T00:00:00Z') returning id`;
                    assert.ok(row);
                    remoteAccounts.set(row.id, remoteId);
                    return row.id;
                };
                const accountId = await account();
                const read = async () => {
                    const [row] = await sql<
                        {
                            name: string | null;
                            nickname: string | null;
                            observed_at: string;
                            changed_at: string;
                        }[]
                    >`select name,nickname,observed_at,changed_at from public.redbark_account where id=${accountId}`;
                    assert.ok(row);
                    return row;
                };
                const original = await read();
                const rename = command(accountId, " Holiday fund ");
                const result = await writeWealthInTransaction(
                    sql,
                    user,
                    rename,
                );
                assert.deepEqual(result, { success: true, id: accountId });
                assert.deepEqual(await read(), {
                    ...original,
                    nickname: "Holiday fund",
                });
                assert.deepEqual(
                    await writeWealthInTransaction(sql, user, rename),
                    result,
                );
                await assert.rejects(
                    () =>
                        writeWealthInTransaction(sql, user, {
                            ...rename,
                            nickname: "Different",
                        }),
                    /Request key was already used/,
                );
                const [{ count: requests }] = await sql<{ count: number }[]>`
                    select count(*)::int as count from public.wealth_request where "user"=${user} and request_id=${rename.requestId}`;
                assert.equal(requests, 1);

                for (const unavailable of [
                    await account(other),
                    await account(user, true),
                    "01ARZ3NDEKTSV4RRFFQ69G5FAW",
                ]) {
                    await assert.rejects(
                        () =>
                            writeWealthInTransaction(
                                sql,
                                user,
                                command(unavailable, "Forbidden"),
                            ),
                        /Bank account is unavailable/,
                    );
                }
                await assert.rejects(
                    () =>
                        writeWealthInTransaction(
                            sql,
                            other,
                            command(accountId, "Foreign update"),
                        ),
                    /Bank account is unavailable/,
                );
                assert.equal((await read()).nickname, "Holiday fund");

                // Check the database boundary too, including JavaScript whitespace and length parity.
                for (const nickname of [
                    "",
                    "  ",
                    " Untrimmed",
                    "Untrimmed\t",
                    "\u00a0Untrimmed",
                    "a".repeat(81),
                    "😀".repeat(41),
                ]) {
                    await assert.rejects(
                        () =>
                            sql.savepoint(async (tx) => {
                                await tx`update public.redbark_account set nickname=${nickname} where id=${accountId}`;
                            }),
                        /redbark_account_nickname_check/,
                    );
                }

                const connection = connections.get(user);
                const source = sources.get(user);
                assert.ok(connection);
                assert.ok(source);
                const remoteTransactionId = randomUUID();
                const [transaction] = await sql<
                    { id: string }[]
                >`insert into public.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at)
                    values(${connection},${accountId},${remoteTransactionId},${sql.json({ id: remoteTransactionId, amount: { amount: 1000, currency: "AUD" }, description: "Salary", status: "posted", date: "2026-10-01" })},now(),now()) returning id`;
                assert.ok(transaction);
                const transactionId = transaction.id;
                const assertLabels = async (expected: string) => {
                    const [receipt] = await sql<{ account_name: string }[]>`
                        select account_name from public.income_candidates(${user},'2026-10-01','2026-10-01','bank','AUD','live') where transaction_id=${transactionId}`;
                    assert.equal(receipt?.account_name, expected);
                    const [wealth] = await sql<
                        {
                            data: {
                                name: string;
                                nickname: string | null;
                                bankName: string;
                            };
                        }[]
                    >`
                        select data from public.bank_account_dto where id=${accountId}`;
                    assert.equal(wealth?.data.name, expected);
                    assert.equal(
                        wealth?.data.nickname,
                        (await read()).nickname,
                    );
                    assert.equal(wealth?.data.bankName, (await read()).name);
                    const [income] = await sql<{ name: string }[]>`
                        select data->>'name' as name from public.income_account_dto where id=${accountId}`;
                    assert.equal(income?.name, expected);
                };
                await assertLabels("Holiday fund");

                // Execute the actual account sync projection, including the provider's new raw name.
                const remoteAccountId = remoteAccounts.get(accountId);
                assert.ok(remoteAccountId);
                await sql`select public.redbark_project_resource(jsonb_populate_record(null::public.redbark_resource,${sql.json(
                    {
                        source_account_id: source,
                        kind: "account_item",
                        scope_id: "",
                        resource_id: remoteAccountId,
                        payload: {
                            id: remoteAccountId,
                            name: "Updated bank product",
                            currency: "AUD",
                            type: "transaction",
                            nickname: "Provider must not override",
                        },
                        seen_cycle: randomUUID(),
                        observed_at: "2026-10-12T00:00:00Z",
                        changed_at: "2026-10-12T00:00:00Z",
                    },
                )}),${connection})`;
                assert.equal((await read()).name, "Updated bank product");
                assert.equal((await read()).nickname, "Holiday fund");
                await assertLabels("Holiday fund");

                for (const nickname of [null, " \t\n"]) {
                    await writeWealthInTransaction(
                        sql,
                        user,
                        command(accountId, "Temporary nickname"),
                    );
                    const before = await read();
                    await writeWealthInTransaction(
                        sql,
                        user,
                        command(accountId, nickname),
                    );
                    assert.deepEqual(await read(), {
                        ...before,
                        nickname: null,
                    });
                    await assertLabels("Updated bank product");
                }
                await sql`update public.redbark_account set name=null where id=${accountId}`;
                const [fallback] = await sql<{ account_name: string }[]>`
                    select account_name from public.income_candidates(${user},'2026-10-01','2026-10-01','bank','AUD','live') where transaction_id=${transactionId}`;
                assert.equal(fallback?.account_name, "Bank account");
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        const [{ count }] = await db<{ count: number }[]>`
            select count(*)::int as count from public."User" where id in (${user},${other})`;
        assert.equal(count, 0, "Nickname fixtures must fully roll back");
        console.log(
            "Nickname validation, ownership, idempotency, provider refresh preservation and SQL display labels passed. Fixtures rolled back.",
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
