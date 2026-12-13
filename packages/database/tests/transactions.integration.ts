import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
    type BillMatchingRule,
    billTransactionKey,
    type TransactionIdentity,
} from "@repo/shared/budget-matching/types";
import { createPublicId, fromPublicId } from "@repo/shared/records/identifiers";
import { refreshBillMatchesInTransaction } from "../budget-matching/jobs";
import {
    readBillMatchingProjectionInTransaction,
    readBillRulesInTransaction,
} from "../budget-matching/read";
import { writeBillMatchingInTransaction } from "../budget-matching/write";
import {
    inTransaction,
    type Transaction,
    transactionClient,
} from "../transaction";
import type { RecurringSuggestionWithEvidence } from "../transactions/types";
import { writeTransactionInTransaction } from "../transactions/write";

/** Rule ownership and recurring decisions are verified using rolled-back isolated owners. */
async function main() {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient(),
        rollback = Symbol("rollback transaction fixtures");
    let verified = false;
    try {
        try {
            await inTransaction(async (sql) => {
                const signal = new AbortController().signal;
                const user = `test-transactions-${randomUUID()}`,
                    other = `test-transactions-${randomUUID()}`;
                for (const id of [user, other])
                    await sql`insert into stash."user"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
                const [connection] =
                    await sql`insert into stash.user_redbark("user",remote_id) values(${user},${`fixture-${user}`}) returning id`;
                const [account] = await sql<
                    { id: string }[]
                >`insert into stash.redbark_account(remote_id,"user",user_redbark_id,name,currency) values(${`fixture-${user}`},${user},${connection.id},'Fixture account','AUD') returning id`;
                const seedTransactions: TransactionIdentity[] = [];
                for (const date of ["2026-08-01", "2026-09-01", "2026-10-01"]) {
                    const [payment] = await sql<
                        { id: string }[]
                    >`insert into stash.redbark_transaction(user_redbark_id,account_id,remote_id,payload,changed_at,observed_at) values(${connection.id},${account.id},${`fixture-${date}`},${sql.json({ date, amount: { amount: -1999, currency: "AUD" }, status: "posted", description: "Fixture subscription payment", merchant_name: "Fixture subscription" })},now(),now()) returning id`;
                    seedTransactions.push({
                        connectionId: connection.id,
                        accountId: account.id,
                        transactionId: payment.id,
                    });
                }
                await sql`insert into stash.redbark_category(user_redbark_id,remote_id,payload,observed_at,changed_at) values(${connection.id},'groceries','{"name":"Groceries"}',now(),now())`;
                const rule = {
                    id: fromPublicId("rule", createPublicId("rule")),
                    name: "Fixture rule",
                    pattern: "fixture",
                    category: "Groceries",
                    direction: "expense" as const,
                    isTransfer: false,
                    enabled: true,
                };
                await writeTransactionInTransaction(sql, user, {
                    action: "rule.save",
                    rule,
                });
                await assert.rejects(
                    () =>
                        writeTransactionInTransaction(sql, other, {
                            action: "rule.save",
                            rule: { ...rule, name: "Foreign rename" },
                        }),
                    /Rule is unavailable/,
                );
                await writeTransactionInTransaction(sql, other, {
                    action: "rule.delete",
                    id: rule.id,
                });
                const [saved] = await sql<
                    { name: string }[]
                >`select name from stash.transaction_rule where id=${rule.id}`;
                assert.equal(saved.name, rule.name);
                await assert.rejects(
                    () =>
                        writeTransactionInTransaction(sql, user, {
                            action: "annotate",
                            connectionId: fromPublicId(
                                "connection",
                                createPublicId("connection"),
                            ),
                            accountId: fromPublicId(
                                "account",
                                createPublicId("account"),
                            ),
                            transactionId: fromPublicId(
                                "txn",
                                createPublicId("txn"),
                            ),
                            category: "Groceries",
                            note: "",
                            isTransfer: false,
                        }),
                    /Transaction is unavailable/,
                );
                const suggestion = {
                    key: "a".repeat(128),
                    legacyKey: "a".repeat(64),
                    name: "Fixture subscription",
                    accountName: "Fixture",
                    direction: "expense",
                    amount: 19.99,
                    currency: "AUD",
                    frequency: "month",
                    nextDue: "2026-11-01",
                    occurrences: 3,
                    firstDate: "2026-08-01",
                    lastDate: "2026-10-01",
                    confidence: "high",
                    seedTransactions,
                } satisfies RecurringSuggestionWithEvidence;
                const command = {
                    action: "recurring.accept" as const,
                    key: suggestion.key,
                };
                const legacyCommand = { ...command, key: suggestion.legacyKey };
                const incomeSeeds: { id: string; version: string }[] = [];
                for (const date of ["2026-08-15", "2026-09-15", "2026-10-15"]) {
                    const [payment] = await sql<
                        { id: string; version: string }[]
                    >`
                        insert into stash.redbark_transaction(user_redbark_id,account_id,remote_id,payload,changed_at,observed_at)
                        values(${connection.id},${account.id},${`fixture-pay-${date}`},
                            ${sql.json({ date, amount: { amount: 50_000, currency: "AUD" }, status: "posted", description: "Fixture salary" })},now(),now())
                        returning id,xmin::text as version`;
                    incomeSeeds.push(payment);
                }
                const incomeSuggestion = {
                    ...suggestion,
                    key: "c".repeat(128),
                    legacyKey: "c".repeat(64),
                    name: "Fixture salary",
                    direction: "income" as const,
                    amount: 500,
                    firstDate: "2026-08-15",
                    lastDate: "2026-10-15",
                    nextDue: "2026-11-15",
                    seedTransactions: incomeSeeds.map(({ id }) => ({
                        connectionId: connection.id,
                        accountId: account.id,
                        transactionId: id,
                    })),
                    incomeSeedVersions: incomeSeeds.map(
                        ({ version }) => version,
                    ),
                };
                await assert.rejects(
                    () =>
                        writeTransactionInTransaction(
                            sql,
                            user,
                            { ...command, key: incomeSuggestion.key },
                            { ...incomeSuggestion, incomeSeedVersions: [] },
                        ),
                    /payments have changed/,
                );
                await assert.rejects(
                    () =>
                        writeTransactionInTransaction(
                            sql,
                            user,
                            { ...command, key: incomeSuggestion.key },
                            {
                                ...incomeSuggestion,
                                incomeSeedVersions:
                                    incomeSuggestion.incomeSeedVersions.map(
                                        (version, index) =>
                                            index === 0 ? "0" : version,
                                    ),
                            },
                        ),
                    /payments have changed/,
                );
                await assert.rejects(
                    () =>
                        sql.savepoint(async (tx) => {
                            await writeTransactionInTransaction(
                                tx,
                                user,
                                command,
                                suggestion,
                            );
                            throw new Error("forced rollback");
                        }),
                    /forced rollback/,
                );
                const [{ count: rolledBack }] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from stash.budget where "user"=${user}`;
                assert.equal(rolledBack, 0);
                await writeTransactionInTransaction(
                    sql,
                    user,
                    legacyCommand,
                    suggestion,
                );
                await writeTransactionInTransaction(sql, user, command);
                await writeTransactionInTransaction(
                    sql,
                    user,
                    legacyCommand,
                    suggestion,
                );
                const [{ count }] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from stash.budget where "user"=${user}`;
                assert.equal(
                    count,
                    1,
                    "Retried recurring decisions cannot create duplicate budgets",
                );
                const [decision] = await sql<
                    { amount: string; group_key: string }[]
                >`select b.amount, d.group_key from stash.recurring_decision d join stash.budget b on b.id=d.budget_id where d."user"=${user}`;
                assert.equal(decision.amount, "19.99");
                assert.equal(decision.group_key, suggestion.key);
                const matching = await readBillRulesInTransaction(sql, user);
                assert.equal(
                    matching.length,
                    1,
                    "Accepting a suggested bill creates one matching rule",
                );
                assert.deepEqual(
                    matching[0].rule.seedTransactions.map(
                        ({ links, ...identity }) => identity,
                    ),
                    seedTransactions,
                );
                assert.ok(
                    matching[0].rule.merchantId,
                    "The shared merchant is used for future matching",
                );
                assert.equal(matching[0].rule.amount, 19.99);
                const [assignment] = await sql<
                    { account_id: string; name: string }[]
                >`select a.account_id,p.name from stash.budget_assignment a join stash.payee p on p.id=a.payee_id and p."user"=a."user" where a."user"=${user}`;
                assert.deepEqual(assignment, {
                    account_id: account.id,
                    name: "Fixture subscription",
                });
                await refreshBillMatchesInTransaction(sql, user, signal);
                const projection =
                    await readBillMatchingProjectionInTransaction(
                        sql,
                        user,
                        "2026-10-01",
                        "2026-11-01",
                    );
                assert.equal(
                    projection.links.get(
                        billTransactionKey(seedTransactions[2]),
                    )?.sourceKey,
                    matching[0].rule.sourceKey,
                );
                const [{ id: nextId }] = await sql<
                    { id: string }[]
                >`insert into stash.redbark_transaction(user_redbark_id,account_id,remote_id,payload,changed_at,observed_at) values(${connection.id},${account.id},'fixture-next',${sql.json({ date: "2026-11-01", amount: { amount: -1999, currency: "AUD" }, status: "posted", description: "Fixture subscription payment", merchant_name: "Fixture subscription" })},now(),now()) returning id`;
                await refreshBillMatchesInTransaction(sql, user, signal);
                const next = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    "2026-11-01",
                    "2026-12-01",
                );
                assert.equal(
                    next.links.get(
                        billTransactionKey({
                            ...seedTransactions[0],
                            transactionId: nextId,
                        }),
                    )?.sourceKey,
                    matching[0].rule.sourceKey,
                    "New payments automatically match the accepted bill",
                );

                // A conflict happens after the budget insert and must roll it and its decision back.
                const conflict = {
                    ...suggestion,
                    key: "b".repeat(128),
                    legacyKey: "b".repeat(64),
                };
                await assert.rejects(
                    () =>
                        sql.savepoint((tx) =>
                            writeTransactionInTransaction(
                                tx,
                                user,
                                {
                                    action: "recurring.accept",
                                    key: conflict.key,
                                },
                                conflict,
                            ),
                        ),
                    /already linked to another bill/,
                );
                const [{ budgets, decisions, payees, rules }] = await sql<
                    {
                        budgets: number;
                        decisions: number;
                        payees: number;
                        rules: number;
                    }[]
                >`select
                    (select count(*)::int from stash.budget where "user"=${user}) as budgets,
                    (select count(*)::int from stash.recurring_decision where "user"=${user}) as decisions,
                    (select count(*)::int from stash.payee where "user"=${user}) as payees,
                    (select count(*)::int from stash.budget_matching_rule where "user"=${user}) as rules`;
                assert.deepEqual(
                    { budgets, decisions, payees, rules },
                    { budgets: 1, decisions: 1, payees: 1, rules: 1 },
                );
                await assert.rejects(
                    () =>
                        sql.savepoint((tx) =>
                            writeTransactionInTransaction(
                                tx,
                                other,
                                command,
                                suggestion,
                            ),
                        ),
                    /payments have changed/,
                );
                await sql`insert into stash.recurring_decision("user",group_key,decision) values(${other},${suggestion.legacyKey},'dismissed')`;
                await writeTransactionInTransaction(
                    sql,
                    other,
                    command,
                    suggestion,
                );
                const otherDecisions = await sql`
                    select group_key, decision from stash.recurring_decision where "user"=${other}`;
                assert.deepEqual(
                    [...otherDecisions],
                    [
                        {
                            group_key: suggestion.legacyKey,
                            decision: "dismissed",
                        },
                    ],
                );
                await writeTransactionInTransaction(
                    sql,
                    user,
                    { action: "recurring.dismiss", key: conflict.key },
                    conflict,
                );
                const [{ dismissedBudgets }] = await sql<
                    { dismissedBudgets: number }[]
                >`select count(*)::int as "dismissedBudgets" from stash.budget where "user"=${user}`;
                assert.equal(
                    dismissedBudgets,
                    1,
                    "Dismissing creates neither a budget nor a rule",
                );
                await writeTransactionInTransaction(
                    sql,
                    user,
                    { action: "recurring.accept", key: incomeSuggestion.key },
                    incomeSuggestion,
                );
                const [savedIncome] =
                    await sql`select direction,amount from stash.budget where "user"=${user} and name=${incomeSuggestion.name}`;
                assert.equal(savedIncome?.direction, "income");
                assert.equal(Number(savedIncome?.amount), 500);
                const incomeRules = await readBillRulesInTransaction(sql, user);
                assert.equal(
                    incomeRules.length,
                    1,
                    "Income suggestions retain their budget without an expense matching rule",
                );
                const [budget] = await sql<
                    { id: string }[]
                >`insert into stash.budget("user",name,direction,amount,currency,frequency,next_due) values(${user},'One-off groceries','expense',100,'AUD','month','2026-10-01') returning id`;
                const [foreignBudget] = await sql<
                    { id: string }[]
                >`insert into stash.budget("user",name,direction,amount,currency,frequency,next_due) values(${other},'Other owner','expense',100,'AUD','month','2026-10-01') returning id`;
                const annotation = {
                    action: "annotate" as const,
                    ...seedTransactions[2],
                    category: "Groceries",
                    note: "One payment",
                    isTransfer: false,
                    budgetItemId: budget.id,
                };
                for (const invalid of [
                    foreignBudget.id,
                    fromPublicId("budget", createPublicId("budget")),
                ])
                    await assert.rejects(
                        () =>
                            writeTransactionInTransaction(sql, user, {
                                ...annotation,
                                budgetItemId: invalid,
                            }),
                        /available budget item/,
                    );
                await assert.rejects(
                    () =>
                        writeTransactionInTransaction(sql, user, {
                            ...annotation,
                            isTransfer: true,
                        }),
                    /not a transfer/,
                );
                await sql`update stash.budget set currency='USD' where id=${budget.id}`;
                await assert.rejects(
                    () => writeTransactionInTransaction(sql, user, annotation),
                    /currency/,
                );
                await sql`update stash.budget set currency='AUD' where id=${budget.id}`;
                await writeTransactionInTransaction(sql, user, annotation);
                await writeTransactionInTransaction(sql, user, annotation);
                const attributed =
                    await readBillMatchingProjectionInTransaction(
                        sql,
                        user,
                        "2026-10-01",
                        "2026-11-01",
                    );
                assert.equal(
                    attributed.assignments.get(
                        billTransactionKey(seedTransactions[2]),
                    )?.budgetId,
                    budget.id,
                );
                assert.equal(
                    attributed.links.has(
                        billTransactionKey(seedTransactions[2]),
                    ),
                    false,
                    "Manual attribution must replace the automatic match",
                );
                assert.equal(
                    attributed.statuses.get(`budget:${budget.id}`)?.amount,
                    19.99,
                );
                assert.equal(
                    attributed.statuses.get(matching[0].rule.sourceKey)?.amount,
                    0,
                );
                assert.equal(
                    (await readBillRulesInTransaction(sql, user)).length,
                    1,
                    "Attribution must not create a rule",
                );
                const later = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    "2026-11-01",
                    "2026-12-01",
                );
                assert.equal(
                    later.assignments.size,
                    0,
                    "Attribution must not apply to the next payment",
                );
                await writeTransactionInTransaction(sql, user, {
                    ...annotation,
                    budgetItemId: null,
                });
                const cleared = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    "2026-10-01",
                    "2026-11-01",
                );
                assert.equal(cleared.assignments.size, 0);
                assert.equal(
                    cleared.links.get(billTransactionKey(seedTransactions[2]))
                        ?.sourceKey,
                    matching[0].rule.sourceKey,
                );
                await verifyBillAccountConditions(sql, user, other, {
                    id: account.id,
                    connectionId: connection.id,
                });
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        console.log(
            "Verified transaction rule ownership, bill account conditions and atomic retry-safe recurring budgets; fixtures rolled back.",
        );
    } finally {
        await db.end({ timeout: 1 });
    }
}

/**
 * Verifies persistence and projection against real cached transfer legs.
 *
 * @param sql - The transaction that will roll back the fixtures.
 * @param user - The owner of the expense and paying accounts.
 * @param other - An unrelated owner whose account must be rejected.
 * @param everyday - The owner's existing paying account.
 */
const verifyBillAccountConditions = async (
    sql: Transaction,
    user: string,
    other: string,
    everyday: { id: string; connectionId: string },
): Promise<void> => {
    /** Adds an account on a separate connection so pairing cannot rely on a shared bank. */
    const addAccount = async (
        owner: string,
        name: string,
    ): Promise<typeof everyday> => {
        const [connection] = await sql<{ id: string }[]>`
            insert into stash.user_redbark("user",remote_id)
            values(${owner},${randomUUID()}) returning id
        `;
        const [account] = await sql<{ id: string }[]>`
            insert into stash.redbark_account(remote_id,"user",user_redbark_id,name,currency)
            values(${randomUUID()},${owner},${connection.id},${name},'AUD') returning id
        `;

        return { ...account, connectionId: connection.id };
    };
    const loan = await addAccount(user, "Home loan");
    const joint = await addAccount(user, "Joint account");
    const foreign = await addAccount(other, "Foreign account");

    /** Records one bank posting and returns the full cached identity. */
    const addPayment = async (
        account: typeof everyday,
        amount: number,
        date: string,
        description: string,
        markTransfer = false,
    ): Promise<TransactionIdentity> => {
        const [payment] = await sql<{ id: string }[]>`
            insert into stash.redbark_transaction(user_redbark_id,account_id,remote_id,payload,changed_at,observed_at)
            values(${account.connectionId},${account.id},${randomUUID()},${sql.json(
                {
                    amount: { amount, currency: "AUD" },
                    status: "posted",
                    date,
                    description,
                },
            )},now(),now()) returning id
        `;
        if (markTransfer)
            await sql`
                insert into stash.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category,note,is_transfer)
                values(${user},${account.connectionId},${account.id},${payment.id},'Groceries','',true)
            `;

        return {
            accountId: account.id,
            connectionId: account.connectionId,
            transactionId: payment.id,
        };
    };

    // The debit is on 1 February in Perth and its receipt is outside the projection
    const debit = await addPayment(
        everyday,
        -25000,
        "2027-01-31T18:30:00Z",
        "TRANSFER 313131",
        true,
    );
    await addPayment(loan, 25000, "2027-02-02", "TRANSFER 313131");
    const ordinary = await addPayment(
        joint,
        -1300,
        "2027-02-01",
        "Card payment",
    );

    // Neither a foreign credit nor an ambiguous receipt confirms a tracked transfer
    await addPayment(everyday, -12000, "2027-02-01", "TRANSFER 414141", true);
    await addPayment(foreign, 12000, "2027-02-01", "TRANSFER 414141");
    await addPayment(everyday, -10000, "2027-02-01", "TRANSFER 515151", true);
    await addPayment(loan, 10000, "2027-01-29", "TRANSFER 515151");
    await addPayment(everyday, -10000, "2027-01-26", "TRANSFER 515151", true);

    const [budget] = await sql<{ id: string }[]>`
        insert into stash.budget("user",name,direction,amount,currency,frequency,next_due)
        values(${user},'Home loan repayment','expense',250,'AUD','month','2027-02-01') returning id
    `;
    const baseRule: BillMatchingRule = {
        id: fromPublicId("matching_rule", createPublicId("matching_rule")),
        sourceKey: `budget:${budget.id}`,
        name: "Home loan repayment",
        enabled: true,
        currency: "AUD",
        merchantId: null,
        merchantName: null,
        amount: null,
        amountTolerance: 0,
        intervalDays: null,
        intervalToleranceDays: 0,
        descriptionKeywords: [],
        seedTransactions: [],
    };
    for (const { conditions, payments, amount } of [
        { conditions: { transfersOnly: true }, payments: [debit], amount: 250 },
        {
            conditions: { toAccountIds: [loan.id, joint.id] },
            payments: [debit],
            amount: 250,
        },
        {
            conditions: { fromAccountIds: [joint.id, everyday.id] },
            payments: [debit, ordinary],
            amount: 263,
        },
        {
            conditions: {
                transfersOnly: true,
                fromAccountIds: [joint.id],
                toAccountIds: [loan.id],
            },
            payments: [],
            amount: 0,
        },
    ]) {
        await writeBillMatchingInTransaction(sql, user, {
            action: "rule.save",
            requestId: randomUUID(),
            rule: { ...baseRule, ...conditions },
        });

        await refreshBillMatchesInTransaction(
            sql,
            user,
            new AbortController().signal,
        );
        const projection = await readBillMatchingProjectionInTransaction(
            sql,
            user,
            "2027-02-01",
            "2027-02-02",
        );
        const saved = projection.sources.find(
            ({ rule }) => rule.id === baseRule.id,
        )?.rule;
        assert.equal(saved?.transfersOnly, conditions.transfersOnly);
        assert.deepEqual(saved?.fromAccountIds, conditions.fromAccountIds);
        assert.deepEqual(saved?.toAccountIds, conditions.toAccountIds);

        assert.deepEqual(
            new Set(projection.links.keys()),
            new Set(payments.map(billTransactionKey)),
        );
        const status = projection.statuses.get(baseRule.sourceKey);
        assert.equal(status?.transactionCount, payments.length);
        assert.equal(status?.amount, amount);
    }

    const suggestion = await writeBillMatchingInTransaction(sql, user, {
        action: "suggest",
        transactionIds: [debit],
    });
    assert.equal(suggestion.prefill?.amount, 275);
    await assert.rejects(
        () =>
            writeBillMatchingInTransaction(sql, user, {
                action: "rule.save",
                requestId: randomUUID(),
                rule: { ...baseRule, toAccountIds: [foreign.id] },
            }),
        /Choose available tracked accounts/,
    );

    // The consumer can import the receiving account's page before the funding account's page
    const variable = await addAccount(user, "Variable home loan");
    const [debt] = await sql<{ id: string }[]>`
        insert into stash.liability("user",name,type,wealth_type,currency,start_balance,linked_account)
        values(${user},'Variable home loan','loan','mortgage','AUD',150000,${variable.id}) returning id
    `;
    const receivingRules: BillMatchingRule[] = [
        { ...baseRule, toAccountIds: [loan.id] },
        {
            ...baseRule,
            id: fromPublicId("matching_rule", createPublicId("matching_rule")),
            sourceKey: `liability:${debt.id}`,
            name: "Variable home loan",
            toAccountIds: [variable.id],
        },
    ];
    for (const rule of receivingRules)
        await writeBillMatchingInTransaction(sql, user, {
            action: "rule.save",
            requestId: randomUUID(),
            rule,
        });

    /** Sends a bank posting through the same cache trigger used by the consumer. */
    const importPosting = async (
        account: typeof everyday,
        id: string,
        amount: number,
        description: string,
        status: string,
    ): Promise<void> => {
        const [bank] = await sql<
            { source_account_id: string; account_id: string }[]
        >`
            select u.remote_id as source_account_id,a.remote_id as account_id
            from stash.redbark_account a
            join stash.user_redbark u on u.id=a.user_redbark_id
            where a.id=${account.id}
        `;
        await sql`
            insert into stash.redbark_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle)
            values(${bank.source_account_id},'transaction',${bank.account_id},${id},${sql.json(
                {
                    id,
                    object: "transaction",
                    account: bank.account_id,
                    date: "2027-03-08",
                    status,
                    amount: { amount, currency: "AUD" },
                    direction: amount > 0 ? "credit" : "debit",
                    description,
                    reference: null,
                    extended_description: null,
                },
            )},${randomUUID()})
            on conflict(source_account_id,kind,scope_id,resource_id)
            do update set payload=excluded.payload,observed_at=now(),changed_at=now()
        `;
    };

    const readMarch = () =>
        readBillMatchingProjectionInTransaction(
            sql,
            user,
            "2027-03-01",
            "2027-04-01",
        );
    const initial = await readMarch();
    for (const rule of receivingRules)
        assert.equal(initial.statuses.get(rule.sourceKey)?.status, "not_paid");

    await importPosting(
        loan,
        "txn_fixed_credit",
        86072,
        "ANZ M-BANKING TRANSFER 718215 FROM 123456789",
        "posted",
    );
    await importPosting(
        variable,
        "txn_variable_credit",
        33000,
        "ANZ M-BANKING TRANSFER 718216 FROM 123456789",
        "pending",
    );
    await importPosting(
        joint,
        "txn_funding",
        119072,
        "Transfer into spending account",
        "posted",
    );
    const awaitingJob = await readMarch();
    assert.equal(
        awaitingJob.statuses.get(receivingRules[0].sourceKey)?.status,
        "not_paid",
    );

    const signal = new AbortController().signal;
    await refreshBillMatchesInTransaction(sql, user, signal);
    const firstImport = await readMarch();
    assert.equal(
        firstImport.statuses.get(receivingRules[0].sourceKey)?.status,
        "paid",
        "A posted loan credit must pay the budget expense even before the outgoing leg is imported",
    );
    assert.equal(
        firstImport.statuses.get(receivingRules[1].sourceKey)?.status,
        "not_paid",
    );

    await importPosting(
        variable,
        "txn_variable_credit",
        33000,
        "ANZ M-BANKING TRANSFER 718216 FROM 123456789",
        "posted",
    );
    await importPosting(
        everyday,
        "txn_fixed_debit",
        -86072,
        "ANZ M-BANKING FUNDS TFER TRANSFER 718215 TO 013456987654321",
        "posted",
    );
    await refreshBillMatchesInTransaction(sql, user, signal);
    await refreshBillMatchesInTransaction(sql, user, signal);
    const complete = await readMarch();
    for (const [rule, amount] of [
        [receivingRules[0], 860.72],
        [receivingRules[1], 330],
    ] as const) {
        assert.deepEqual(complete.statuses.get(rule.sourceKey), {
            status: "paid",
            ruleId: rule.id,
            transactionCount: 1,
            amount,
            lastPaidDate: "2027-03-08",
        });
    }

    assert.equal(
        complete.links.size,
        2,
        "A retry and a newly paired debit each leave one match per repayment",
    );
};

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
