import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createPublicId, fromPublicId } from "../records/identifiers";
import { inTransaction, transactionClient } from "../transaction";
import {
    matchesRuleConditions,
    readRuleConditions,
} from "../transactions/rule-conditions";
import { writeTransactionInTransaction } from "../transactions/write";
import type { Json } from "../types/supabase";

/** All DDL and synthetic fixtures roll back, including when testing the pending migration. */
async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    const rollback = Symbol("rollback rule conditions verification");
    const user = `test-rule-conditions-${randomUUID()}`;
    const other = `test-rule-conditions-${randomUUID()}`;
    const pending = process.env.RULE_CONDITIONS_TEST_PENDING_MIGRATION === "1";
    const [before] =
        await db`select exists(select 1 from information_schema.columns where table_schema='public' and table_name='transaction_rule' and column_name='conditions') as installed`;
    let verified = false;
    try {
        await inTransaction(async (sql) => {
            if (pending) {
                assert.equal(
                    before.installed,
                    false,
                    "Pending migration must not already be installed",
                );
                await sql.unsafe(
                    await readFile(
                        new URL(
                            "../../setup/supabase/migrations/20261010142541_transaction_rule_conditions.sql",
                            import.meta.url,
                        ),
                        "utf8",
                    ),
                );
            }
            const cases: { text: string; pattern: string; conditions: Json }[] =
                [
                    {
                        text: "TELCO broadband",
                        pattern: "telco",
                        conditions: [["telco", "broadband"], ["fibre"]],
                    },
                    {
                        text: "telco mobile",
                        pattern: "telco",
                        conditions: [["telco", "broadband"], ["fibre"]],
                    },
                    {
                        text: "Fibre bill",
                        pattern: "telco",
                        conditions: [["telco", "broadband"], ["fibre"]],
                    },
                    { text: "TELCO", pattern: "telco", conditions: null },
                    {
                        text: "10%_ [BILL]",
                        pattern: "10%_",
                        conditions: [["\u00a010%_\u00a0", "[bill]"]],
                    },
                    {
                        text: "10xx bill",
                        pattern: "10%_",
                        conditions: [["10%_", "[bill]"]],
                    },
                    { text: "😀", pattern: "emoji", conditions: [["😀"]] },
                    {
                        text: "😀".repeat(160),
                        pattern: "😀".repeat(160),
                        conditions: null,
                    },
                    ...[
                        [],
                        [[]],
                        {},
                        ["telco"],
                        [[42]],
                        [["telco"], []],
                        [["telco"], [null]],
                        [[" "]],
                        [["a"]],
                        [["x".repeat(161)]],
                        [["😀".repeat(81)]],
                        [Array.from({ length: 21 }, () => "telco")],
                    ].map((conditions) => ({
                        text: "telco",
                        pattern: "telco",
                        conditions,
                    })),
                    {
                        text: "telco",
                        pattern: "telco",
                        conditions: Array.from({ length: 10 }, () => [
                            "telco",
                            "telco",
                        ]),
                    },
                ];
            const outcomes = await sql<
                { matches: boolean }[]
            >`select public.transaction_rule_matches(x.text,x.pattern,x.conditions) as matches from jsonb_to_recordset(${sql.json(cases)}) as x(text text,pattern text,conditions jsonb)`;
            outcomes.forEach((outcome, index) => {
                const test = cases[index];
                assert.equal(
                    outcome.matches,
                    matchesRuleConditions(test.text, {
                        pattern: test.pattern,
                        conditions:
                            test.conditions == null
                                ? undefined
                                : readRuleConditions(
                                      test.conditions,
                                      test.pattern,
                                  ),
                    }),
                    `SQL/TypeScript parity for case ${index}`,
                );
            });
            for (const owner of [user, other])
                await sql`insert into public."User"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
            const [connection] =
                await sql`insert into public.user_redbark("user",remote_id) values(${user},${user}) returning id`;
            const [foreignConnection] =
                await sql`insert into public.user_redbark("user",remote_id) values(${other},${other}) returning id`;
            const account = fromPublicId("account", createPublicId("account"));
            const foreignAccount = fromPublicId(
                "account",
                createPublicId("account"),
            );
            await sql`insert into public.redbark_account(id,remote_id,"user",user_redbark_id,name,type,currency) values(${account},'fixture-account',${user},${connection.id},'Fixture','transaction','aud'),(${foreignAccount},'foreign-account',${other},${foreignConnection.id},'Foreign','transaction','aud')`;
            for (const link of [connection.id, foreignConnection.id])
                for (const name of ["Transfers", "Groceries", "Utilities"])
                    await sql`insert into public.redbark_category(user_redbark_id,remote_id,payload,observed_at,changed_at) values(${link},${name},${sql.json({ name })},now(),now())`;
            const rule = {
                id: fromPublicId("rule", createPublicId("rule")),
                name: "Condition fixture",
                pattern: "old pattern",
                conditions: [["telco", "broadband"], ["fibre"]],
                category: "Transfers",
                direction: "any" as const,
                isTransfer: true,
                enabled: true,
            };
            await writeTransactionInTransaction(sql, user, {
                action: "rule.save",
                rule,
            });
            await writeTransactionInTransaction(sql, user, {
                action: "rule.save",
                rule: {
                    ...rule,
                    id: fromPublicId("rule", createPublicId("rule")),
                    conditions: [["😀", "bill"]],
                    enabled: false,
                },
            });
            const [saved] =
                await sql`select pattern,conditions from public.transaction_rule where id=${rule.id}`;
            assert.equal(saved.pattern, "telco");
            assert.deepEqual(saved.conditions, rule.conditions);
            await assert.rejects(
                () =>
                    writeTransactionInTransaction(sql, other, {
                        action: "rule.save",
                        rule,
                    }),
                /Rule is unavailable/,
            );
            await writeTransactionInTransaction(sql, other, {
                action: "rule.delete",
                id: rule.id,
            });
            assert.equal(
                (
                    await sql`select id from public.transaction_rule where id=${rule.id}`
                ).length,
                1,
            );
            await assert.rejects(
                () =>
                    writeTransactionInTransaction(sql, user, {
                        action: "rule.save",
                        rule: { ...rule, conditions: [[]] },
                    }),
                /Too small/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(async (tx) => {
                        await tx`update public.transaction_rule set conditions='[["telco"],[]]'::jsonb where id=${rule.id}`;
                    }),
                /transaction_rule_conditions_check/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(async (tx) => {
                        await tx`update public.transaction_rule set pattern='different' where id=${rule.id}`;
                    }),
                /transaction_rule_conditions_check/,
            );
            // A legacy API write and legacy RPC both replace the whole predicate safely.
            await writeTransactionInTransaction(sql, user, {
                action: "rule.save",
                rule: { ...rule, pattern: "legacy", conditions: undefined },
            });
            assert.deepEqual(
                (
                    await sql`select conditions from public.transaction_rule where id=${rule.id}`
                )[0].conditions,
                [["legacy"]],
            );
            await writeTransactionInTransaction(sql, user, {
                action: "rule.save",
                rule,
            });
            await sql`select public.stash_save_rule(${user},${rule.id},'Legacy RPC','legacy','Transfers','any',true,true)`;
            assert.deepEqual(
                (
                    await sql`select pattern,conditions from public.transaction_rule where id=${rule.id}`
                )[0],
                { pattern: "legacy", conditions: null },
            );
            await assert.rejects(
                () =>
                    sql.savepoint(async (tx) => {
                        await tx`select public.stash_save_rule(${other},${rule.id},'Foreign','foreign','Transfers','any',true,true)`;
                    }),
                /Rule not found/,
            );
            await writeTransactionInTransaction(sql, user, {
                action: "rule.save",
                rule,
            });
            await sql`update public.transaction_rule set created_at='2000-01-01' where id=${rule.id}`;
            const transactions = [
                { id: "partial", amount: -1000, description: "Telco mobile" },
                { id: "and", amount: -2000, description: "Telco broadband" },
                { id: "or", amount: -3000, description: "Fibre bill" },
                {
                    id: "manual",
                    amount: -4000,
                    description: "Telco broadband manual",
                },
                {
                    id: "income-partial",
                    amount: 1000,
                    description: "Telco mobile",
                },
                {
                    id: "income-and",
                    amount: 2000,
                    description: "Telco broadband",
                },
                { id: "income-or", amount: 3000, description: "Fibre bill" },
                {
                    id: "income-manual",
                    amount: 4000,
                    description: "Telco broadband manual",
                },
            ].map((item) => ({
                user_redbark_id: connection.id,
                account_id: account,
                id: fromPublicId("txn", createPublicId("txn")),
                remote_id: item.id,
                payload: sql.json({
                    id: item.id,
                    account: "fixture-account",
                    amount: { amount: item.amount, currency: "aud" },
                    description: item.description,
                    status: "posted",
                    date: "2026-09-01",
                }),
                observed_at: "2026-09-01T00:00:00Z",
                changed_at: "2026-09-01T00:00:00Z",
            }));
            await sql`insert into public.redbark_transaction ${sql(transactions)}`;
            await sql`insert into public.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at) values(${foreignConnection.id},${foreignAccount},'foreign','{"id":"foreign","account":"foreign-account","amount":{"amount":-90000,"currency":"aud"},"description":"Telco mobile","status":"posted","date":"2026-09-01"}',now(),now())`;
            for (const transaction of transactions.filter((row) =>
                ["manual", "income-manual"].includes(row.remote_id),
            ))
                await sql`insert into public.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,is_transfer) values(${user},${connection.id},${account},${transaction.id},'Groceries',false)`;
            await writeTransactionInTransaction(sql, other, {
                action: "rule.save",
                rule: {
                    ...rule,
                    id: fromPublicId("rule", createPublicId("rule")),
                    pattern: "telco",
                    conditions: [["telco", "mobile"]],
                },
            });
            await writeTransactionInTransaction(sql, user, {
                action: "rule.save",
                rule: {
                    ...rule,
                    id: fromPublicId("rule", createPublicId("rule")),
                    conditions: [["telco", "mobile"]],
                    category: "Utilities",
                    isTransfer: false,
                },
            });
            const spending =
                await sql`select category,amount from public.notification_spending(${user},'2026-09-01','2026-09-01') order by amount`;
            assert.deepEqual(
                spending.map((row) => [row.category, Number(row.amount)]),
                [
                    ["Utilities", 10],
                    ["Groceries", 40],
                ],
            );
            const income =
                await sql`select t.remote_id as transaction_id from public.income_candidates(${user},'2026-09-01','2026-09-01','bank','AUD','live') c join public.redbark_transaction t on t.id=c.transaction_id order by t.remote_id`;
            assert.deepEqual(
                income.map((row) => row.transaction_id),
                ["income-manual", "income-partial"],
            );
            await sql`update public.transaction_rule set direction='expense' where id=${rule.id}`;
            assert.equal(
                (
                    await sql`select * from public.income_candidates(${user},'2026-09-01','2026-09-01','bank','AUD','live')`
                ).length,
                4,
            );
            await sql`update public.transaction_rule set direction='income' where id=${rule.id}`;
            assert.equal(
                (
                    await sql`select * from public.notification_spending(${user},'2026-09-01','2026-09-01')`
                ).length,
                4,
            );
            await sql`update public.transaction_rule set direction='any',enabled=false where id=${rule.id}`;
            assert.equal(
                (
                    await sql`select * from public.income_candidates(${user},'2026-09-01','2026-09-01','bank','AUD','live')`
                ).length,
                4,
            );
            const permissions =
                await sql`select role,has_function_privilege(role,'public.transaction_rule_matches(text,text,jsonb)','execute') as allowed from (values('anon'),('authenticated'),('service_role')) r(role)`;
            assert.deepEqual(
                permissions.map((row) => [row.role, row.allowed]),
                [
                    ["anon", false],
                    ["authenticated", false],
                    ["service_role", true],
                ],
            );
            verified = true;
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        try {
            const [after] =
                await db`select exists(select 1 from information_schema.columns where table_schema='public' and table_name='transaction_rule' and column_name='conditions') as installed`;
            assert.equal(
                after.installed,
                before.installed,
                "Test must not persist the pending migration",
            );
            assert.equal(
                (
                    await db`select id from public."User" where id in (${user},${other})`
                ).length,
                0,
                "Test owners must roll back",
            );
        } finally {
            await db.end({ timeout: 1 });
        }
    }
    assert.ok(verified);
    console.log(
        `Verified SQL/TypeScript AND/OR parity, Unicode/literal bounds, persistence, legacy writes, ownership, constraints, income/digest matching, annotations, direction and grants; ${pending ? "pending migration and fixtures rolled back" : "fixtures rolled back and installed migration retained"}.`,
    );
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
