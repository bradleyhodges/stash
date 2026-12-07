import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import { incomeCommandSchema } from "@repo/shared/income/schemas";
import { createPublicId, fromPublicId } from "@repo/shared/records/identifiers";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import { writeBudgetPlanInTransaction } from "../budget/write";
import { writeIncomeInTransaction } from "../income/write";
import { inTransaction, transactionClient } from "../transaction";
import { writeWealthInTransaction } from "../wealth/write";

const allocationId = () =>
    fromPublicId("allocation", createPublicId("allocation"));

/** Verifies allocations and database permissions on migrated PostgreSQL using rollback-only fixtures. */
const main = async (): Promise<void> => {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");

    const db = transactionClient();
    const rollback = Symbol("rollback");
    const owners = [randomUUID(), randomUUID()];
    let checked = false;

    try {
        // The native tables grant runtime access while keeping table privileges private
        const grants = await db<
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
                has_table_privilege(current_user, c.oid, 'SELECT')
                    and has_table_privilege(current_user, c.oid, 'INSERT')
                    and has_table_privilege(current_user, c.oid, 'UPDATE')
                    and has_table_privilege(current_user, c.oid, 'DELETE') as runtime_access
            from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'stash' and c.relkind = 'r'
                and c.relname in ('budget_allocation', 'budget_assignment')
            order by c.relname`;
        assert.deepEqual(
            grants.map((grant) => grant.name),
            ["budget_allocation", "budget_assignment"],
        );
        for (const grant of grants)
            assert.deepEqual(
                [grant.rls, grant.public_access, grant.runtime_access],
                [true, false, true],
                grant.name,
            );

        try {
            await inTransaction(async (sql) => {
                const [user, other] = owners;
                const accounts: string[] = [],
                    goals: string[] = [],
                    budgets: string[] = [];
                for (const owner of owners) {
                    await sql`insert into stash."user"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
                    const [connection] = await sql<{ id: string }[]>`
                        insert into stash.user_redbark("user",remote_id) values(${owner},${`fixture-${randomUUID()}`}) returning id`;
                    assert.ok(connection);
                    for (const name of [
                        "Fixture category",
                        "Mortgage",
                        "Rent",
                        "Utilities",
                    ])
                        await sql`insert into stash.redbark_category(user_redbark_id,remote_id,payload,observed_at,changed_at) values(${connection.id},${name},${sql.json({ id: name, name, archived: false })},now(),now())`;
                    const [account] = await sql<{ id: string }[]>`
                        insert into stash.redbark_account(remote_id,"user",user_redbark_id,name,currency) values(${`fixture-${randomUUID()}`},${owner},${connection.id},'Fixture account','AUD') returning id`;
                    assert.ok(account);
                    accounts.push(account.id);
                    const [goal] = await sql<
                        { id: string }[]
                    >`insert into stash.wealth_goal("user",name,currency,target_amount,saved_amount) values(${owner},'Fixture goal','AUD',1000,100) returning id`;
                    goals.push(goal.id);
                    const [budget] = await sql<
                        { id: string }[]
                    >`insert into stash.budget("user",name,direction,currency,amount,frequency,next_due) values(${owner},'Fixture budget','expense','AUD',100,'month','2026-10-10') returning id`;
                    budgets.push(budget.id);
                }
                const run = (command: object, owner = user) =>
                    writeBudgetPlanInTransaction(
                        sql,
                        owner,
                        budgetPlanCommandSchema.parse({
                            requestId: randomUUID(),
                            ...command,
                        }),
                    );
                const wealth = (command: object) =>
                    writeWealthInTransaction(
                        sql,
                        user,
                        wealthCommandSchema.parse({
                            requestId: randomUUID(),
                            ...command,
                        }),
                    );
                const incomeSource = (command: object) =>
                    writeIncomeInTransaction(
                        sql,
                        user,
                        incomeCommandSchema.parse({
                            requestId: randomUUID(),
                            ...command,
                        }),
                    );
                const loan = await wealth({
                    action: "liability.create",
                    liability: {
                        name: "Fixture mortgage",
                        type: "mortgage",
                        currency: "AUD",
                        startBalance: 10000,
                        currentBalance: 9000,
                        interestRate: 5,
                        minimumPayment: 500,
                        frequency: "month",
                        linkedAccountId: null,
                        balanceSource: "manual",
                    },
                });
                const property = await wealth({
                    action: "asset.create",
                    asset: {
                        kind: "property",
                        name: "Fixture home",
                        currency: "AUD",
                        purchaseValue: 100000,
                        currentValue: 100000,
                        valuationDate: null,
                        isPrimaryResidence: false,
                    },
                    finance: { mode: "outright" },
                });
                const rent = await incomeSource({
                    action: "rental.create",
                    rental: {
                        name: "Fixture rent",
                        propertyId: property.id,
                        amount: 500,
                        currency: "AUD",
                        frequency: "week",
                        startDate: "2026-01-01",
                        endDate: null,
                        nextDue: "2026-10-10",
                        linkedAccountId: accounts[0],
                    },
                });
                const job = await incomeSource({
                    action: "employment.create",
                    employment: {
                        employer: {
                            legalName: "Fixture employer",
                            abn: null,
                            domain: null,
                        },
                        type: "full",
                        status: "employed",
                        startDate: "2026-01-01",
                        endDate: null,
                        resignDate: null,
                        annualSalary: 100000,
                        netPay: 3000,
                        currency: "AUD",
                        payFrequency: "2w",
                        payDayOfWeek: 0,
                        payDayOfMonth: null,
                        secondPayDayOfMonth: null,
                        annualBonusAmount: null,
                        annualBonusPercent: null,
                        bonusFrequency: null,
                        superPercent: 12,
                        claimTaxFreeThreshold: true,
                        linkedAccountId: accounts[0],
                    },
                });
                for (const sourceKey of [
                    `liability:${loan.id}`,
                    `employment:${job.id}`,
                    `rental:${rent.id}`,
                ]) {
                    const detail = {
                        sourceKey,
                        category: "Fixture category",
                        merchant: "",
                        accountId: null,
                        fundingSourceKey: null,
                    };
                    await run({
                        action: "assignment.save",
                        assignment: detail,
                    });
                    await assert.rejects(
                        () =>
                            run(
                                {
                                    action: "assignment.save",
                                    assignment: detail,
                                },
                                other,
                            ),
                        /source is no longer available/,
                    );
                    if (!sourceKey.startsWith("liability:"))
                        await assert.rejects(
                            () =>
                                run({
                                    action: "assignment.save",
                                    assignment: {
                                        ...detail,
                                        accountId: accounts[0],
                                    },
                                }),
                            /receiving account in Income/,
                        );
                }
                await run({
                    action: "assignment.save",
                    assignment: {
                        sourceKey: `liability:${loan.id}`,
                        category: "Mortgage",
                        merchant: "",
                        accountId: accounts[0],
                        fundingSourceKey: `rental:${rent.id}`,
                    },
                });
                await sql`update stash.property set deleted_at=now() where id=${property.id}`;
                await assert.rejects(
                    () =>
                        run({
                            action: "assignment.save",
                            assignment: {
                                sourceKey: `rental:${rent.id}`,
                                category: "Rent",
                                merchant: "",
                                accountId: null,
                                fundingSourceKey: null,
                            },
                        }),
                    /rental property is no longer available/,
                );
                const assignment = {
                    sourceKey: `budget:${budgets[0]}`,
                    category: "Utilities",
                    merchant: "Fixture merchant",
                    accountId: accounts[0],
                    fundingSourceKey: null,
                };
                await run({ action: "assignment.save", assignment });
                const [stored] = await sql<
                    { category: string; merchant: string; account_id: string }[]
                >`select category,merchant,account_id from stash.budget_assignment where "user"=${user} and source_key=${assignment.sourceKey}`;
                assert.deepEqual(stored, {
                    category: assignment.category,
                    merchant: assignment.merchant,
                    account_id: accounts[0],
                });
                await assert.rejects(
                    () => run({ action: "assignment.save", assignment }, other),
                    /source is no longer available/,
                );
                await assert.rejects(
                    () =>
                        run({
                            action: "assignment.save",
                            assignment: {
                                ...assignment,
                                accountId: accounts[1],
                            },
                        }),
                    /available account/,
                );
                await assert.rejects(
                    () =>
                        run({
                            action: "assignment.save",
                            assignment: {
                                ...assignment,
                                fundingSourceKey: `budget:${budgets[0]}`,
                            },
                        }),
                    /Choose income/,
                );
                await assert.rejects(
                    () =>
                        run({
                            action: "assignment.save",
                            assignment: {
                                ...assignment,
                                fundingSourceKey: `budget:${budgets[1]}`,
                            },
                        }),
                    /source is no longer available/,
                );
                const [income] = await sql<
                    { id: string }[]
                >`insert into stash.budget("user",name,direction,currency,amount,frequency,next_due) values(${user},'Fixture income','income','AUD',4000,'month','2026-10-10') returning id`;
                await run({
                    action: "assignment.save",
                    assignment: {
                        ...assignment,
                        fundingSourceKey: `budget:${income.id}`,
                    },
                });
                const allocation = {
                    id: allocationId(),
                    name: "Fixture savings",
                    preset: "emergency_fund",
                    mode: "fixed",
                    amount: 200,
                    accountId: accounts[0],
                    goalId: goals[0],
                    enabled: true,
                };
                const command = {
                    action: "allocation.save",
                    requestId: randomUUID(),
                    allocation,
                };
                const first = await run(command);
                assert.deepEqual(
                    await run(command),
                    first,
                    "Identical retries are replayed",
                );
                await assert.rejects(
                    () =>
                        run({
                            ...command,
                            allocation: { ...allocation, amount: 201 },
                        }),
                    /different data/,
                );
                const [count] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from stash.budget_allocation where "user"=${user}`;
                assert.equal(count.count, 1);
                await assert.rejects(
                    () =>
                        run({
                            action: "allocation.save",
                            allocation: {
                                ...allocation,
                                accountId: accounts[1],
                            },
                        }),
                    /available account/,
                );
                await assert.rejects(
                    () =>
                        run({
                            action: "allocation.save",
                            allocation: { ...allocation, goalId: goals[1] },
                        }),
                    /active goal/,
                );
                await assert.rejects(
                    () => run({ action: "allocation.save", allocation }, other),
                    /unavailable/,
                );
                await assert.rejects(
                    () =>
                        run(
                            { action: "allocation.archive", id: allocation.id },
                            other,
                        ),
                    /unavailable/,
                );
                await assert.rejects(
                    () =>
                        run({
                            action: "allocation.save",
                            allocation: { ...allocation, id: allocationId() },
                        }),
                    /preset is already/,
                );
                await assert.rejects(
                    () =>
                        run({
                            action: "allocation.save",
                            allocation: {
                                ...allocation,
                                id: allocationId(),
                                preset: "custom",
                            },
                        }),
                    /goal already/,
                );
                await run({
                    action: "allocation.save",
                    allocation: { ...allocation, amount: 250 },
                });
                const [saved] = await sql<
                    { amount: string; saved_amount: string }[]
                >`select a.amount,g.saved_amount from stash.budget_allocation a join stash.wealth_goal g on g.id=a.goal_id where a.id=${allocation.id}`;
                assert.equal(Number(saved.amount), 250);
                assert.equal(
                    Number(saved.saved_amount),
                    100,
                    "Planning does not change actual goal savings",
                );
                const remainder = {
                    ...allocation,
                    id: allocationId(),
                    preset: "cash_savings",
                    mode: "remainder",
                    amount: 0,
                    goalId: null,
                };
                await run({ action: "allocation.save", allocation: remainder });
                await assert.rejects(
                    () =>
                        run({
                            action: "allocation.save",
                            allocation: {
                                ...remainder,
                                id: allocationId(),
                                preset: "custom",
                            },
                        }),
                    /Only one allocation/,
                );
                await run({ action: "allocation.archive", id: remainder.id });
                await run({
                    action: "allocation.save",
                    allocation: { ...remainder, id: allocationId() },
                });
                const accountCommands = (accountId: string | null) => [
                    ...[assignment.sourceKey, `liability:${loan.id}`].map(
                        (sourceKey) => ({
                            action: "assignment.save",
                            assignment: { ...assignment, sourceKey, accountId },
                        }),
                    ),
                    {
                        action: "allocation.save",
                        allocation: { ...allocation, accountId },
                    },
                ];
                const acceptAccount = async (reason: string) => {
                    for (const command of accountCommands(accounts[0]))
                        await assert.doesNotReject(() => run(command), reason);
                    const linked = await sql<{ account_id: string }[]>`
                        select account_id from stash.budget_assignment
                        where "user"=${user} and source_key in (${assignment.sourceKey},${`liability:${loan.id}`})
                        union all select account_id from stash.budget_allocation where id=${allocation.id}`;
                    assert.equal(linked.length, 3);
                    assert.ok(
                        linked.every((row) => row.account_id === accounts[0]),
                    );
                };
                const rejectAccount = async (accountId = accounts[0]) => {
                    for (const command of accountCommands(accountId))
                        await assert.rejects(
                            () => run(command),
                            /available account/,
                        );
                };

                // The picker uppercases provider currencies; every budget writer must agree.
                await sql`update stash.redbark_account set currency='aud' where id=${accounts[0]}`;
                await acceptAccount(
                    "Lowercase account currency must match AUD without a balance",
                );
                await sql`insert into stash.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at)
                    select user_redbark_id,id,${sql.json({ currency: "AuD", current: { amount: 1000 } })},now(),now()
                    from stash.redbark_account where id=${accounts[0]}`;
                await sql`update stash.redbark_account set currency='usd' where id=${accounts[0]}`;
                await acceptAccount(
                    "The normalized balance currency takes precedence over the account",
                );
                await sql`update stash.redbark_account set currency='aud' where id=${accounts[0]}`;
                await sql`update stash.redbark_balance set payload=${sql.json({ currency: null })} where account_id=${accounts[0]}`;
                await acceptAccount(
                    "A missing balance currency falls back to the account currency",
                );
                await sql`update stash.redbark_balance set payload=${sql.json({ currency: "usd" })} where account_id=${accounts[0]}`;
                await rejectAccount();
                await sql`update stash.redbark_balance set deleted_at=now() where account_id=${accounts[0]}`;
                await acceptAccount(
                    "An archived balance falls back to the account currency",
                );
                await rejectAccount(accounts[1]);
                await rejectAccount("01ARZ3NDEKTSV4RRFFQ69G5FAV");
                await sql`update stash.redbark_account set currency='USD' where id=${accounts[0]}`;
                await rejectAccount();
                await sql`update stash.redbark_account set currency='AUD',deleted_at=now() where id=${accounts[0]}`;
                await rejectAccount();
                await sql`update stash.wealth_goal set deleted_at=now() where id=${goals[0]}`;
                await assert.rejects(
                    () =>
                        run({
                            action: "allocation.save",
                            allocation: { ...allocation, accountId: null },
                        }),
                    /active goal/,
                );
                checked = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert(checked);
        const remaining =
            await db`select id from stash."user" where id in ${db(owners)}`;
        assert.equal(remaining.length, 0);
        console.log(
            "Budget allocation ownership, currency, idempotency, uniqueness, persistence and RLS/grants passed; all fixtures rolled back.",
        );
    } finally {
        await db.end();
    }
};

main().catch((error: unknown) => {
    console.error(
        error instanceof assert.AssertionError
            ? error.message
            : `Allocation integration verification failed (${error instanceof Error ? error.name : "unknown"}).`,
    );
    process.exitCode = 1;
});
