/** Read-only checks of existing plans, plus rollback-only schedule/ownership fixtures. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { incomeCommandSchema } from "@repo/shared/income/schemas";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import { readBudgetPlan } from "../budget/read";
import { employmentDto } from "../income/read";
import { writeIncomeInTransaction } from "../income/write";
import { inTransaction, transactionClient } from "../transaction";
import type { Tables } from "../types/supabase";
import { liabilityDto } from "../wealth/read";
import { writeWealthInTransaction } from "../wealth/write";

async function main() {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    try {
        const users = await db<
            { id: string }[]
        >`select id from stash."user" order by id limit 10`;
        for (const user of users) {
            const plan = await readBudgetPlan(user.id, "2026-10-09");
            const owned = await db<{ source: string; id: string }[]>`
                select 'budget' as source,id::text from stash.budget where "user"=${user.id} and deleted_at is null
                union all select 'employment',id::text from stash.employment where "user"=${user.id} and deleted_at is null
                union all select 'rental',r.id::text from stash.rental_income r join stash.property p on p.id=r.property_id and p."user"=${user.id} and p.deleted_at is null where r."user"=${user.id} and r.deleted_at is null
                union all select 'liability',id::text from stash.liability where "user"=${user.id} and deleted_at is null`;
            const ids = new Set(owned.map((row) => `${row.source}:${row.id}`));
            assert(
                plan.entries.every((entry) => ids.has(entry.id)),
                "Every returned source must belong to the caller",
            );
            assert.equal(
                new Set(plan.entries.map((e) => e.id)).size,
                plan.entries.length,
                "Sources must not be copied by asset links",
            );
            const [expected] = await db<
                { salary: number; rent: number }[]
            >`select
                coalesce((select sum(net_pay * case pay_frequency when 'w' then 52 when '2w' then 26 when '4w' then 13 when 'm' then 12 when '2m' then 6 when 'x2m' then 24 end / 12) from stash.employment where "user"=${user.id} and deleted_at is null and pay_currency='AUD' and status in ('employed','waiting_start') and start_date<='2026-10-09' and (end_date is null or end_date>='2026-10-09')),0)::float8 as salary,
                coalesce((select sum(r.amount * case r.frequency when 'week' then 52 when 'fortnight' then 26 when 'month' then 12 when 'quarter' then 4 when 'year' then 1 end / 12) from stash.rental_income r join stash.property p on p.id=r.property_id and p."user"=${user.id} and p.deleted_at is null where r."user"=${user.id} and r.deleted_at is null and r.currency='AUD' and r.start_date<='2026-10-09' and (r.end_date is null or r.end_date>='2026-10-09')),0)::float8 as rent`;
            const total = (source: string) =>
                plan.entries
                    .filter(
                        (e) =>
                            e.source === source &&
                            e.active &&
                            e.currency === "AUD",
                    )
                    .reduce((sum, e) => sum + (e.monthlyAmount ?? 0), 0);
            assert(Math.abs(total("employment") - expected.salary) < 0.01);
            assert(Math.abs(total("rental") - expected.rent) < 0.01);
        }
        assert.deepEqual(
            (await readBudgetPlan(`nonexistent-${randomUUID()}`, "2026-10-09"))
                .entries,
            [],
            "Unknown owners cannot read another user's plan",
        );
        const rollback = Symbol("rollback");
        let verified = false;
        try {
            await inTransaction(async (sql) => {
                const user = `test-plan-${randomUUID()}`,
                    other = `test-plan-${randomUUID()}`;
                for (const id of [user, other])
                    await sql`insert into stash."user"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
                const liability = {
                    name: "Fixture split",
                    type: "mortgage",
                    currency: "AUD",
                    startBalance: 10000,
                    currentBalance: 10000,
                    interestRate: 6,
                    minimumPayment: 500,
                    frequency: "fortnight",
                    linkedAccountId: null,
                    balanceSource: "manual",
                    nextPaymentDate: "2026-10-16",
                };
                const runLoan = (input: object, owner = user) =>
                    writeWealthInTransaction(
                        sql,
                        owner,
                        wealthCommandSchema.parse({
                            ...input,
                            requestId: randomUUID(),
                        }),
                    );
                const created = await runLoan({
                    action: "liability.create",
                    liability,
                });
                const readLoan = async () => {
                    const [row] = await sql<
                        { value: Tables<"liability"> }[]
                    >`select to_jsonb(l) as value from stash.liability l where id=${created.id}`;

                    return liabilityDto(row.value, []);
                };
                assert.equal((await readLoan()).nextPaymentDate, "2026-10-16");
                const { nextPaymentDate: _, ...oldLoan } = liability;
                await runLoan({
                    action: "liability.update",
                    id: created.id,
                    liability: oldLoan,
                });
                assert.equal(
                    (await readLoan()).nextPaymentDate,
                    "2026-10-16",
                    "Older clients preserve schedule dates",
                );
                await assert.rejects(
                    () =>
                        runLoan(
                            {
                                action: "liability.update",
                                id: created.id,
                                liability,
                            },
                            other,
                        ),
                    /unavailable/,
                );
                await runLoan({
                    action: "liability.update",
                    id: created.id,
                    liability: { ...liability, nextPaymentDate: null },
                });
                assert.equal((await readLoan()).nextPaymentDate, null);
                const employment = {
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
                    payDayOfWeek: null,
                    payDayOfMonth: null,
                    secondPayDayOfMonth: null,
                    annualBonusAmount: null,
                    annualBonusPercent: null,
                    bonusFrequency: null,
                    superPercent: 12,
                    claimTaxFreeThreshold: true,
                    linkedAccountId: null,
                    nextPayDate: "2026-10-09",
                };
                const runJob = (input: object) =>
                    writeIncomeInTransaction(
                        sql,
                        user,
                        incomeCommandSchema.parse({
                            ...input,
                            requestId: randomUUID(),
                        }),
                    );
                const job = await runJob({
                    action: "employment.create",
                    employment,
                });
                const readJob = async () => {
                    const [row] = await sql<
                        { value: Tables<"employment"> }[]
                    >`select to_jsonb(e) as value from stash.employment e where id=${job.id}`;

                    return employmentDto(row.value, []);
                };
                assert.equal((await readJob()).nextPayDate, "2026-10-09");
                const { nextPayDate: __, ...oldJob } = employment;
                await runJob({
                    action: "employment.update",
                    id: job.id,
                    employment: oldJob,
                });
                assert.equal((await readJob()).nextPayDate, "2026-10-09");
                await runJob({
                    action: "employment.update",
                    id: job.id,
                    employment: { ...employment, nextPayDate: null },
                });
                assert.equal((await readJob()).nextPayDate, null);
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert(verified);
        console.log(
            `Connected plans verified for ${users.length} existing user(s); schedule persistence and ownership fixtures passed and rolled back.`,
        );
    } finally {
        await db.end();
    }
}
main().catch((error: unknown) => {
    console.error(
        error instanceof assert.AssertionError
            ? error.message
            : "Budget integration verification failed before an assertion.",
    );
    process.exitCode = 1;
});
