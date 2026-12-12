import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { commandSchema, redbarkInTransaction } from "../redbark/commands";
import { inTransaction, requireRow, transactionClient } from "../transaction";
import { writeTransactionInTransaction } from "../transactions/write";

/** Imports real resource pages through the leased command and rolls back the fixture. */
test("relinked bank accounts merge proven duplicates and carry user decisions forward", async () => {
    const rollback = new Error("roll back transaction fixtures");
    const owner = randomUUID();
    const user = `test-relink-${randomUUID()}`;
    const source = `source-${randomUUID()}`;
    const credential = "b".repeat(128);

    try {
        await assert.rejects(
            () =>
                inTransaction(async (sql) => {
                    const command = (
                        action: string,
                        data: Record<string, unknown> = {},
                    ) =>
                        redbarkInTransaction(
                            sql,
                            owner,
                            commandSchema.parse({
                                action,
                                account: source,
                                credential,
                                ...data,
                            }),
                        );

                    // Start with two valid accounts sharing the bank's masked account suffix
                    await sql`insert into stash."user"(id,email,username)
                        values (${user},${`${user}@example.invalid`},${user})`;
                    const { id: connection } = requireRow(
                        await sql<{ id: string }[]>`
                        insert into stash.user_redbark("user",remote_id) values (${user},${source}) returning id`,
                    );
                    assert.equal((await command("acquire")).acquired, true);
                    const { cycle_id: cycle } = await command("enqueue", {
                        profile: { id: source, object: "account" },
                        jobs: ["old", "new"].map((scope) => ({
                            key: scope,
                            operation: "list_transactions",
                            input: {},
                            kind: "transaction",
                            scope,
                            reconcile: true,
                            priority: 10,
                        })),
                    });
                    for (const remote of ["old", "new"]) {
                        const payload = {
                            id: remote,
                            object: "account_item",
                            connection: `link-${remote}`,
                            provider: "fiskil",
                            category: "banking",
                            type: "transaction",
                            account_number: "1234",
                            livemode: true,
                            currency: "AUD",
                            institution: {
                                id: "example-bank",
                                name: "Example Bank",
                            },
                        };
                        await sql`insert into stash.redbark_resource
                            (source_account_id,kind,resource_id,payload,seen_cycle)
                            values (${source},'account_item',${remote},${sql.json(payload)},${String(cycle)})`;
                    }
                    await sql`update stash.redbark_account set created_at=now()-interval '1 day'
                        where user_redbark_id=${connection} and remote_id='old'`;

                    // Exercise the same checkpoint path as real provider pages
                    const transactionPayload = (scope: string, id: string) => ({
                        id,
                        account: scope,
                        object: "transaction",
                        date: "2026-12-10",
                        status: "posted",
                        livemode: true,
                        description: "Same description",
                        amount: {
                            amount: id === "credit" ? 2000 : -2000,
                            currency: "AUD",
                        },
                    });

                    const importPage = async (
                        scope: string,
                        ids: string[],
                        complete = false,
                    ): Promise<void> => {
                        const task = requireRow(
                            await sql<{ id: string; revision: number }[]>`
                            select id,revision from stash.redbark_consumer_task
                            where cycle_id=${String(cycle)} and scope_id=${scope}`,
                        );
                        await command("commit", {
                            task_id: task.id,
                            revision: task.revision,
                            complete,
                            state: {},
                            children: [],
                            records: ids.map((id) => ({
                                id,
                                payload: transactionPayload(scope, id),
                            })),
                        });
                    };
                    await importPage("old", ["stable", "credit", "old-only"]);
                    const prior = requireRow(
                        await sql<{ id: string; account_id: string }[]>`
                        select id,account_id from stash.redbark_transaction
                        where user_redbark_id=${connection} and remote_id='stable'`,
                    );
                    const oldCredit = requireRow(
                        await sql<{ id: string }[]>`
                        select id from stash.redbark_transaction where user_redbark_id=${connection} and remote_id='credit'`,
                    );
                    await sql`insert into stash.redbark_category(user_redbark_id,remote_id,payload,observed_at,changed_at)
                        values (${connection},'fixture-category','{"name":"Fixture Category"}',now(),now())`;
                    await sql`insert into stash.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note)
                        values (${user},${connection},${prior.account_id},${prior.id},'Fixture Category','Keep this note')`;
                    await sql`insert into stash.income_assignment("user",provider,connection_id,account_id,transaction_id,target_type)
                        values (${user},'bank',${connection},${prior.account_id},${oldCredit.id},'ignore')`;
                    const seed = {
                        connectionId: connection,
                        accountId: prior.account_id,
                        transactionId: prior.id,
                    };
                    await sql`insert into stash.budget_matching_rule("user",source_key,name,currency,conditions,seed_transactions)
                        values (${user},'budget:fixture','Fixture','AUD','{}',${sql.json([seed])})`;
                    await sql`create table if not exists stash.bill_payment_match (
                        "user" text not null,
                        transaction_id text references stash.redbark_transaction(id) on delete cascade,
                        rule_id text not null, paid_on date not null, amount numeric not null,
                        primary key ("user",transaction_id)
                    )`;
                    await sql`insert into stash.bill_payment_match("user",transaction_id,rule_id,paid_on,amount)
                        values (${user},${prior.id},'legacy-rule','2026-12-10',2000)`;

                    await importPage("new", ["stable", "credit", "new-only"]);
                    const visible = await sql<
                        { id: string; account_id: string; remote_id: string }[]
                    >`
                        select id,account_id,remote_id from stash.redbark_transaction
                        where user_redbark_id=${connection} and deleted_at is null order by remote_id`;
                    assert.deepEqual(
                        visible.map((row) => row.remote_id),
                        ["credit", "new-only", "old-only", "stable"],
                    );
                    const canonical = requireRow(
                        visible.filter((row) => row.remote_id === "stable"),
                    );
                    assert.notEqual(canonical.id, prior.id);
                    assert.equal(
                        requireRow(
                            await sql<{ transaction_id: string }[]>`
                        select transaction_id from stash.bill_payment_match where "user"=${user}`,
                        ).transaction_id,
                        canonical.id,
                    );
                    assert.equal(
                        requireRow(
                            await sql<
                                { transaction_id: string; note: string }[]
                            >`
                        select transaction_id,note from stash.transaction_annotation where "user"=${user}`,
                        ).note,
                        "Keep this note",
                    );
                    assert.equal(
                        requireRow(
                            await sql<{ transaction_id: string }[]>`
                        select transaction_id from stash.transaction_annotation where "user"=${user}`,
                        ).transaction_id,
                        canonical.id,
                    );
                    assert.equal(
                        requireRow(
                            await sql<{ transaction_id: string }[]>`
                        select transaction_id from stash.income_assignment where "user"=${user}`,
                        ).transaction_id,
                        requireRow(
                            visible.filter((row) => row.remote_id === "credit"),
                        ).id,
                    );
                    assert.deepEqual(
                        requireRow(
                            await sql<{ seed_transactions: unknown }[]>`
                        select seed_transactions from stash.budget_matching_rule where "user"=${user}`,
                        ).seed_transactions,
                        [
                            {
                                connectionId: connection,
                                accountId: canonical.account_id,
                                transactionId: canonical.id,
                            },
                        ],
                    );

                    // Replaying the old account page must not make the alias visible again
                    await importPage("old", ["stable"]);
                    const [replayed] = await sql<{ id: string }[]>`
                        select id from stash.redbark_transaction
                        where user_redbark_id=${connection} and remote_id='stable' and deleted_at is null`;
                    assert.equal(replayed?.id, canonical.id);
                    const resolved = requireRow(
                        await sql<{ transaction_id: string }[]>`
                        select transaction_id from stash.resolve_bank_transaction(${user},${connection},${prior.account_id},${prior.id})`,
                    );
                    assert.equal(resolved.transaction_id, canonical.id);

                    // An edit submitted from the original record still reaches the canonical row
                    await writeTransactionInTransaction(sql, user, {
                        ...seed,
                        action: "annotate",
                        category: "Fixture Category",
                        isTransfer: false,
                        note: "Edited through old link",
                    });
                    assert.equal(
                        requireRow(
                            await sql<{ note: string }[]>`
                        select note from stash.transaction_annotation where transaction_id=${canonical.id}`,
                        ).note,
                        "Edited through old link",
                    );
                    assert.equal(
                        (
                            await sql`
                        select * from stash.resolve_bank_transaction('another-owner',${connection},${prior.account_id},${prior.id})`
                        ).length,
                        0,
                    );

                    // Two independently reviewed copies must not lose either conflicting note
                    for (const scope of ["old", "new"]) {
                        await sql`insert into stash.redbark_resource
                            (source_account_id,kind,scope_id,resource_id,payload,seen_cycle)
                            values (${source},'transaction',${scope},'conflict',${sql.json(transactionPayload(scope, "conflict"))},${String(cycle)})`;
                        await sql`insert into stash.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note)
                            select ${user},t.user_redbark_id,t.account_id,t.id,'Fixture Category',${scope}
                            from stash.redbark_transaction t join stash.redbark_account a
                                on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id
                            where t.user_redbark_id=${connection} and a.remote_id=${scope} and t.remote_id='conflict'`;
                    }
                    await importPage("new", ["conflict"]);
                    const conflictingNotes = await sql<{ note: string }[]>`
                        select n.note from stash.transaction_annotation n join stash.redbark_transaction t on t.id=n.transaction_id
                        where n."user"=${user} and t.remote_id='conflict' and t.deleted_at is null order by n.note`;
                    assert.deepEqual(
                        conflictingNotes.map(({ note }) => note),
                        ["new", "old"],
                    );

                    // If the preferred account disappears, the surviving feed regains the transaction and its links
                    await importPage("old", [], true);
                    await importPage("new", [], true);
                    await sql`update stash.redbark_resource set deleted_at=now()
                        where source_account_id=${source} and kind='account_item' and resource_id='new'`;
                    await command("finish");
                    assert.equal(
                        requireRow(
                            await sql<{ transaction_id: string }[]>`
                        select transaction_id from stash.resolve_bank_transaction(${user},${connection},${canonical.account_id},${canonical.id})`,
                        ).transaction_id,
                        prior.id,
                    );
                    assert.equal(
                        requireRow(
                            await sql<{ transaction_id: string }[]>`
                        select n.transaction_id from stash.transaction_annotation n join stash.redbark_transaction t on t.id=n.transaction_id
                        where n."user"=${user} and t.remote_id='stable'`,
                        ).transaction_id,
                        prior.id,
                    );

                    throw rollback;
                }),
            (error: unknown) => error === rollback,
        );
    } finally {
        await transactionClient().end();
    }
});
