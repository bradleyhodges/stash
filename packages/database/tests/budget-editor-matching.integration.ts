import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import { billMatchingCommandSchema } from "@repo/shared/budget-matching/schemas";
import { createPublicId, fromPublicId } from "@repo/shared/records/identifiers";
import { writeBudgetPlanInTransaction } from "../budget/write";
import { refreshBillMatchesInTransaction } from "../budget-matching/jobs";
import {
    readBillMatchingProjectionInTransaction,
    readBillRulesInTransaction,
} from "../budget-matching/read";
import { writeBillMatchingInTransaction } from "../budget-matching/write";
import { inTransaction, transactionClient } from "../transaction";

/** Verifies the budget editor and matching rules against migrated PostgreSQL and rolls back the fixtures. */
const main = async (): Promise<void> => {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");

    const db = transactionClient(),
        rollback = Symbol("rollback");
    let checked = false;
    try {
        try {
            await inTransaction(async (sql) => {
                const signal = new AbortController().signal;

                // The native tables require RLS, private ACLs and CRUD access for the runtime
                const grants = await sql<
                    {
                        name: string;
                        rls: boolean;
                        public_access: boolean;
                        runtime_access: boolean;
                    }[]
                >`
                    select c.relname as name, c.relrowsecurity as rls,
                        exists (
                            select 1 from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) as permission
                            where permission.grantee = 0
                        ) as public_access,
                        has_table_privilege('stash_app', c.oid, 'SELECT')
                            and has_table_privilege('stash_app', c.oid, 'INSERT')
                            and has_table_privilege('stash_app', c.oid, 'UPDATE')
                            and has_table_privilege('stash_app', c.oid, 'DELETE') as runtime_access
                    from pg_class c join pg_namespace n on n.oid = c.relnamespace
                    where n.nspname = 'stash' and c.relkind = 'r'
                        and c.relname in ('budget_editor_state', 'budget_matching_rule', 'bill_payment_match')
                    order by c.relname`;
                assert.deepEqual(
                    grants.map((grant) => grant.name),
                    [
                        "bill_payment_match",
                        "budget_editor_state",
                        "budget_matching_rule",
                    ],
                );
                for (const grant of grants)
                    assert.deepEqual(
                        [grant.rls, grant.public_access, grant.runtime_access],
                        [true, false, true],
                        grant.name,
                    );

                const user = randomUUID(),
                    other = randomUUID(),
                    account = fromPublicId(
                        "account",
                        createPublicId("account"),
                    ),
                    foreignAccount = fromPublicId(
                        "account",
                        createPublicId("account"),
                    );
                const createConnection = async (owner: string, acc: string) => {
                    await sql`insert into stash."user"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
                    const [created] = await sql<
                        { id: string }[]
                    >`insert into stash.user_redbark("user",remote_id) values(${owner},${`fixture-${owner}`}) returning id`;
                    assert.match(
                        created.id,
                        /^[0-9A-HJKMNP-TV-Z]{26}$/,
                        "fixtures use the database's real connection ULID default",
                    );
                    await sql`insert into stash.redbark_account(id,remote_id,"user",user_redbark_id,name,currency) values(${acc},${`fixture-account-${owner}`},${owner},${created.id},'Fixture account','aud')`;

                    return created.id;
                };
                const connection = await createConnection(user, account),
                    foreignConnection = await createConnection(
                        other,
                        foreignAccount,
                    );
                await sql`insert into stash.redbark_category(user_redbark_id,remote_id,payload,observed_at,changed_at) values (${connection},'fixture-bills','{"name":"Bills","archived":false}',now(),now())`;
                const revision = async () => {
                    const [r] = await sql<
                        { revision: string }[]
                    >`select revision::text from stash.budget_editor_state where "user"=${user}`;

                    return r?.revision ?? "initial";
                };
                const run = (command: object) =>
                    writeBudgetPlanInTransaction(
                        sql,
                        user,
                        budgetPlanCommandSchema.parse({
                            requestId: randomUUID(),
                            ...command,
                        }),
                    );
                await run({
                    action: "preferences.save",
                    visibleColumns: ["monthly"],
                });
                assert.equal(
                    await revision(),
                    "initial",
                    "first preferences save also preserves the editor revision",
                );
                const budgetId = fromPublicId(
                    "budget",
                    createPublicId("budget"),
                );
                const item = {
                    sourceKey: `budget:${budgetId}`,
                    category: "Bills",
                    merchant: "Acme",
                    accountId: account,
                    fundingSourceKey: null,
                    priority: "essential",
                    budget: {
                        id: budgetId,
                        name: "Internet",
                        direction: "expense",
                        amount: 100,
                        currency: "AUD",
                        frequency: "month",
                        nextDue: "2026-10-01",
                    },
                };
                const command = {
                    action: "items.save",
                    requestId: randomUUID(),
                    expectedRevision: await revision(),
                    items: [item],
                    categoryOrder: ["Bills"],
                    itemOrder: [item.sourceKey],
                };
                const saved = await run(command);
                assert.equal(saved.success, true);
                assert.deepEqual(
                    await run(command),
                    saved,
                    "retries reuse ledger result despite revision change",
                );
                const [{ count }] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from stash.budget where id=${budgetId}`;
                assert.equal(count, 1);
                const originalRevision = await revision();
                await run({
                    action: "preferences.save",
                    visibleColumns: ["monthly", "status"],
                });
                assert.equal(
                    await revision(),
                    originalRevision,
                    "column preferences do not invalidate drafts",
                );
                await assert.rejects(
                    () => run({ ...command, requestId: randomUUID() }),
                    /changed while you were editing/,
                );
                await assert.rejects(
                    () =>
                        run({
                            ...command,
                            expectedRevision: originalRevision,
                            items: [{ ...item, priority: "optional" }],
                        }),
                    /already used/,
                );
                const missingId = fromPublicId(
                    "budget",
                    createPublicId("budget"),
                );
                const invalidItemResult = await sql.savepoint(async (save) =>
                    writeBudgetPlanInTransaction(
                        save,
                        user,
                        budgetPlanCommandSchema.parse({
                            ...command,
                            requestId: randomUUID(),
                            expectedRevision: originalRevision,
                            items: [
                                {
                                    ...item,
                                    sourceKey: `budget:${missingId}`,
                                    budget: {
                                        ...item.budget,
                                        id: missingId,
                                    },
                                    accountId: foreignAccount,
                                },
                            ],
                            itemOrder: [`budget:${missingId}`],
                        }),
                    ),
                );
                assert.ok("failures" in invalidItemResult);
                assert.equal(invalidItemResult.failures.length, 1);
                assert.match(
                    invalidItemResult.failures[0].error,
                    /same currency/,
                );
                assert.deepEqual(invalidItemResult.savedSourceKeys, []);
                assert.equal(
                    (
                        await sql`select id from stash.budget where id=${missingId}`
                    ).length,
                    0,
                    "all failed draft rows roll back",
                );
                await sql`update stash.budget set amount=101 where id=${budgetId}`;
                assert.notEqual(
                    await revision(),
                    originalRevision,
                    "older mutation routes invalidate a draft",
                );
                const seedId = fromPublicId("txn", createPublicId("txn")),
                    nextId = fromPublicId("txn", createPublicId("txn")),
                    foreignId = fromPublicId("txn", createPublicId("txn"));
                for (const [id, conn, acc, date] of [
                    [seedId, connection, account, "2026-09-01"],
                    [nextId, connection, account, "2026-10-01"],
                    [
                        foreignId,
                        foreignConnection,
                        foreignAccount,
                        "2026-09-01",
                    ],
                ]) {
                    const remoteId = `fixture-transaction-${date}`;
                    await sql`insert into stash.redbark_transaction(id,remote_id,user_redbark_id,account_id,payload,changed_at,observed_at) values(${id},${remoteId},${conn},${acc},${sql.json({ id: remoteId, account: `fixture-account-${acc === account ? user : other}`, date, description: "ACME INTERNET PAYMENT", merchant_name: "Acme", amount: { amount: -10000, currency: "aud" }, status: "posted" })},now(),now())`;
                }
                const identity = {
                    connectionId: connection,
                    accountId: account,
                    transactionId: seedId,
                };
                const match = (command: object) =>
                    writeBillMatchingInTransaction(
                        sql,
                        user,
                        billMatchingCommandSchema.parse({
                            requestId: randomUUID(),
                            ...command,
                        }),
                    );
                const suggested = await writeBillMatchingInTransaction(
                    sql,
                    user,
                    billMatchingCommandSchema.parse({
                        action: "suggest",
                        transactionIds: [identity],
                    }),
                );
                assert.equal(
                    "amount" in suggested && suggested.amount,
                    100,
                    "bank minor units are converted before inference",
                );
                const rule = {
                    id: fromPublicId(
                        "matching_rule",
                        createPublicId("matching_rule"),
                    ),
                    sourceKey: item.sourceKey,
                    name: "Internet",
                    enabled: true,
                    currency: "AUD",
                    merchantId: null,
                    merchantName: "Acme",
                    amount: 100,
                    amountTolerance: 0,
                    intervalDays: 30,
                    intervalToleranceDays: 2,
                    descriptionKeywords: ["internet"],
                    seedTransactions: [identity],
                };
                const ruleCommand = {
                    action: "rule.save",
                    requestId: randomUUID(),
                    rule,
                };
                assert.deepEqual(
                    await match(ruleCommand),
                    await match(ruleCommand),
                );
                const [reopened] = await readBillRulesInTransaction(sql, user);
                const requestsBefore =
                    await sql`select count(*) from stash.wealth_request where "user"=${user}`;
                const restored = await writeBillMatchingInTransaction(
                    sql,
                    user,
                    {
                        action: "payments.read",
                        transactionIds: [
                            ...reopened.rule.seedTransactions.map(
                                ({
                                    connectionId,
                                    accountId,
                                    transactionId,
                                }) => ({
                                    connectionId,
                                    accountId,
                                    transactionId,
                                }),
                            ),
                            {
                                connectionId: foreignConnection,
                                accountId: foreignAccount,
                                transactionId: foreignId,
                            },
                            {
                                ...identity,
                                transactionId: fromPublicId(
                                    "txn",
                                    createPublicId("txn"),
                                ),
                            },
                        ],
                    },
                );
                assert.ok("transactions" in restored && restored.transactions);
                assert.equal(
                    restored.transactions.length,
                    1,
                    "saved payment hydration excludes foreign and missing transactions",
                );
                assert.equal(restored.transactions[0].id, seedId);
                assert.equal(restored.transactions[0].date, "2026-09-01");
                assert.equal(restored.transactions[0].amount, -100);
                assert.equal(restored.transactions[0].merchant, "Acme");
                assert.equal(
                    restored.transactions[0].accountName,
                    "Fixture account",
                );
                assert.deepEqual(
                    await sql`select count(*) from stash.wealth_request where "user"=${user}`,
                    requestsBefore,
                    "reading selected payments does not create mutation ledger entries",
                );
                await assert.rejects(
                    () =>
                        writeBillMatchingInTransaction(sql, user, {
                            action: "suggest",
                            transactionIds: [
                                {
                                    connectionId: foreignConnection,
                                    accountId: foreignAccount,
                                    transactionId: foreignId,
                                },
                            ],
                        }),
                    /available booked payments/,
                );
                await assert.rejects(
                    () =>
                        match({
                            action: "rule.save",
                            rule: {
                                ...rule,
                                seedTransactions: [
                                    {
                                        connectionId: foreignConnection,
                                        accountId: foreignAccount,
                                        transactionId: foreignId,
                                    },
                                ],
                            },
                        }),
                    /Selected payments/,
                );
                await refreshBillMatchesInTransaction(sql, user, signal);
                let projection = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    "2026-10-01",
                    "2026-11-01",
                );
                assert.equal(
                    projection.statuses.get(item.sourceKey)?.status,
                    "paid",
                );
                assert.equal(
                    projection.statuses.get(item.sourceKey)?.transactionCount,
                    1,
                );

                const paymentWindow = {
                    through: "2026-11-01",
                    fromBySource: new Map([[item.sourceKey, "2026-10-01"]]),
                };
                const november = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    "2026-11-01",
                    "2026-12-01",
                    paymentWindow,
                );
                assert.equal(
                    november.automaticPaymentDates?.get(item.sourceKey),
                    "2026-10-01",
                    "the last eligible automatic payment still informs the next month",
                );
                assert.equal(november.links.size, 0);
                assert.equal(
                    november.statuses.get(item.sourceKey)?.status,
                    "not_paid",
                );

                const beforePayment =
                    await readBillMatchingProjectionInTransaction(
                        sql,
                        user,
                        "2026-10-01",
                        "2026-11-01",
                        { ...paymentWindow, through: "2026-09-30" },
                    );
                assert.equal(beforePayment.automaticPaymentDates.size, 0);

                // A manual attribution prevents the same transaction from rescheduling the bill
                await sql`insert into stash.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note,is_transfer,budget_id) values(${user},${connection},${account},${nextId},'Bills','',false,${budgetId})`;
                const manuallyAssigned =
                    await readBillMatchingProjectionInTransaction(
                        sql,
                        user,
                        "2026-11-01",
                        "2026-12-01",
                        paymentWindow,
                    );
                assert.equal(manuallyAssigned.automaticPaymentDates.size, 0);
                await sql`delete from stash.transaction_annotation where "user"=${user} and user_redbark_id=${connection} and account_id=${account} and transaction_id=${nextId}`;

                await sql`update stash.redbark_transaction set payload=jsonb_set(payload,'{description}',to_jsonb('DEBIT CARD PURCHASE DEPARTMENT OF TRANSPOR PERTH AUS'::text)) where id=${seedId} and user_redbark_id=${connection} and account_id=${account}`;
                await match({
                    action: "rule.save",
                    rule: {
                        ...rule,
                        merchantName: "Transport WA",
                        merchantNames: ["Department of Transport"],
                        amount: 1000,
                        descriptionKeywords: [
                            "transport",
                            "wa",
                            "perth",
                            "aus",
                        ],
                    },
                });
                await refreshBillMatchesInTransaction(sql, user, signal);
                const explicitProjection =
                    await readBillMatchingProjectionInTransaction(
                        sql,
                        user,
                        "2026-09-01",
                        "2026-10-01",
                    );
                assert.equal(
                    explicitProjection.statuses.get(item.sourceKey)
                        ?.transactionCount,
                    1,
                    "selected historical payments survive narrower future conditions in the SQL projection",
                );
                assert.equal(
                    explicitProjection.statuses.get(item.sourceKey)?.amount,
                    100,
                );
                assert.deepEqual(
                    (await readBillRulesInTransaction(sql, user))[0].rule
                        .merchantNames,
                    ["Department of Transport"],
                    "merchant aliases persist alongside legacy names",
                );
                await sql`update stash.redbark_transaction set payload=jsonb_set(payload,'{description}',to_jsonb('ACME INTERNET PAYMENT'::text)) where id=${seedId} and user_redbark_id=${connection} and account_id=${account}`;
                await match({ action: "rule.save", rule });
                const batchBudget = fromPublicId(
                        "budget",
                        createPublicId("budget"),
                    ),
                    batchRule = fromPublicId(
                        "matching_rule",
                        createPublicId("matching_rule"),
                    );
                const batchItem = {
                    ...item,
                    sourceKey: `budget:${batchBudget}`,
                    budget: {
                        ...item.budget,
                        id: batchBudget,
                        name: "Other bill",
                    },
                };
                const batchCommand = {
                    action: "items.save",
                    expectedRevision: await revision(),
                    items: [batchItem],
                    categoryOrder: ["Bills"],
                    itemOrder: [item.sourceKey, batchItem.sourceKey],
                    matchingRules: [
                        {
                            ...rule,
                            id: batchRule,
                            sourceKey: batchItem.sourceKey,
                            intervalDays: null,
                            intervalToleranceDays: 0,
                            seedTransactions: [],
                        },
                    ],
                };
                await run(batchCommand);
                await assert.rejects(
                    () =>
                        match({
                            action: "rule.save",
                            rule: {
                                ...rule,
                                id: batchRule,
                                sourceKey: batchItem.sourceKey,
                            },
                        }),
                    /already linked to another bill/,
                );
                assert.equal(
                    (
                        await sql`select id from stash.budget_matching_rule where id=${batchRule}`
                    ).length,
                    1,
                    "new bill and its rule save in the same draft",
                );
                const invalidId = fromPublicId(
                    "budget",
                    createPublicId("budget"),
                );
                const invalidRuleResult = await sql.savepoint(async (save) =>
                    writeBudgetPlanInTransaction(
                        save,
                        user,
                        budgetPlanCommandSchema.parse({
                            ...batchCommand,
                            requestId: randomUUID(),
                            expectedRevision: await revision(),
                            items: [
                                {
                                    ...batchItem,
                                    sourceKey: `budget:${invalidId}`,
                                    budget: {
                                        ...batchItem.budget,
                                        id: invalidId,
                                    },
                                },
                            ],
                            itemOrder: [`budget:${invalidId}`],
                            matchingRules: [
                                {
                                    ...rule,
                                    id: fromPublicId(
                                        "matching_rule",
                                        createPublicId("matching_rule"),
                                    ),
                                    sourceKey: `budget:${invalidId}`,
                                    seedTransactions: [
                                        {
                                            connectionId: foreignConnection,
                                            accountId: foreignAccount,
                                            transactionId: foreignId,
                                        },
                                    ],
                                },
                            ],
                        }),
                    ),
                );
                assert.ok("failures" in invalidRuleResult);
                assert.equal(invalidRuleResult.failures.length, 1);
                assert.equal(invalidRuleResult.failures[0].kind, "rule");
                assert.match(
                    invalidRuleResult.failures[0].error,
                    /Selected payments/,
                );
                assert.deepEqual(invalidRuleResult.savedSourceKeys, [
                    `budget:${invalidId}`,
                ]);
                assert.equal(
                    (
                        await sql`select id from stash.budget where id=${invalidId}`
                    ).length,
                    1,
                    "a rejected rule preserves its independently valid budget",
                );
                await match({ action: "rule.delete", id: batchRule });
                const [category] = await sql<
                    { name: string }[]
                >`select name from stash.redbark_category where user_redbark_id=${connection} and stash.stash_transaction_category_available(${user},name) order by name limit 1`;
                assert.ok(category);
                await sql`insert into stash.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note,is_transfer) values(${user},${connection},${account},${nextId},${category.name},'',true)`;
                await refreshBillMatchesInTransaction(sql, user, signal);
                projection = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    "2026-10-01",
                    "2026-11-01",
                );
                assert.equal(
                    projection.statuses.get(item.sourceKey)?.status,
                    "not_paid",
                    "transfer annotations exclude matching",
                );
                // More than 10,000 eligible daily charges exercise real keyset pages and interval carryover.
                // Empty descriptors avoid unrelated merchant enrichment jobs in this rollback fixture.
                await sql`insert into stash.redbark_transaction(remote_id,user_redbark_id,account_id,payload,changed_at,observed_at)
                    select 'history-'||i,${connection},${account},jsonb_build_object('id','history-'||i,'account',${`fixture-account-${user}`}::text,'date',case when i=499 then ('1990-01-01'::date+i+1)::text||'T00:00:00+14:00' when i=501 then ('1990-01-01'::date+i-1)::text||'T23:00:00-12:00' else ('1990-01-01'::date+i)::text end,'amount',jsonb_build_object('amount',-100,'currency','AUD'),'status','posted'),now(),now() from generate_series(0,10049) i`;
                const [historySeed] = await sql<
                    { id: string }[]
                >`select id from stash.redbark_transaction where user_redbark_id=${connection} and account_id=${account} and remote_id='history-0'`;
                await match({
                    action: "rule.save",
                    rule: {
                        ...rule,
                        merchantName: null,
                        amount: 1,
                        amountTolerance: 0,
                        intervalDays: 1,
                        intervalToleranceDays: 0,
                        descriptionKeywords: [],
                        seedTransactions: [
                            {
                                connectionId: connection,
                                accountId: account,
                                transactionId: historySeed.id,
                            },
                        ],
                    },
                });
                const finalDay = new Date(
                    Date.parse("1990-01-01") + 10049 * 86400000,
                )
                    .toISOString()
                    .slice(0, 10);
                const followingDay = new Date(Date.parse(finalDay) + 86400000)
                    .toISOString()
                    .slice(0, 10);
                await refreshBillMatchesInTransaction(sql, user, signal);
                projection = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    finalDay,
                    followingDay,
                );
                assert.equal(
                    projection.statuses.get(item.sourceKey)?.status,
                    "paid",
                    "long-lived rules survive 10,000 rows and timestamp reorderings across a page boundary",
                );
                assert.equal(
                    projection.statuses.get(item.sourceKey)?.transactionCount,
                    1,
                );
                assert.equal(
                    projection.links.size,
                    1,
                    "history links are discarded outside the requested window",
                );
                await sql`update stash.budget set currency='USD' where id=${budgetId}`;
                let managed = await readBillRulesInTransaction(sql, user);
                assert.equal(
                    managed.length,
                    1,
                    "currency changes do not hide rules from management",
                );
                assert.match(managed[0].issue ?? "", /different currency/);
                projection = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    finalDay,
                    followingDay,
                );
                assert.equal(
                    projection.statuses.size,
                    0,
                    "currency-mismatched rules do not participate in matching",
                );
                assert.equal(projection.links.size, 0);
                assert.equal(
                    (await readBillRulesInTransaction(sql, other)).length,
                    0,
                    "management stays owner-scoped",
                );
                await match({ action: "rule.delete", id: rule.id });
                assert.equal(
                    (await readBillRulesInTransaction(sql, user)).length,
                    0,
                );
                const replacement = {
                    ...rule,
                    id: fromPublicId(
                        "matching_rule",
                        createPublicId("matching_rule"),
                    ),
                    currency: "USD",
                    intervalDays: null,
                    intervalToleranceDays: 0,
                    seedTransactions: [],
                };
                await match({ action: "rule.save", rule: replacement });
                managed = await readBillRulesInTransaction(sql, user);
                assert.equal(
                    managed[0].issue,
                    null,
                    "removal permits a replacement in the source's current currency",
                );
                await sql`update stash.budget set deleted_at=now() where id=${budgetId}`;
                managed = await readBillRulesInTransaction(sql, user);
                assert.equal(
                    managed.length,
                    1,
                    "archived sources remain visible in rule management",
                );
                assert.match(managed[0].issue ?? "", /unavailable/);
                projection = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    finalDay,
                    followingDay,
                );
                assert.equal(
                    projection.sources.length,
                    0,
                    "archived bill rules are not projected",
                );
                assert.equal(projection.statuses.size, 0);
                await match({ action: "rule.delete", id: replacement.id });
                assert.equal(
                    (await readBillRulesInTransaction(sql, user)).length,
                    0,
                    "archived source rules remain removable",
                );
                checked = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.equal(checked, true);
        console.log(
            "Budget editor/matching migration, grants, atomicity, idempotency, ownership, revision and projection integration checks passed (rolled back)",
        );
    } finally {
        await db.end({ timeout: 2 });
    }
};

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
