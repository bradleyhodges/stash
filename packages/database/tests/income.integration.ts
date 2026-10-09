/** Live verification compares cached reads; all write fixtures are rolled back. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readIncomeState } from "../income/read";
import { readIncomeReceipts } from "../income/receipts";
import type { EmploymentInput, IncomeCommand } from "../income/types";
import { writeIncomeInTransaction } from "../income/write";
import { inTransaction, transactionClient } from "../transaction";

function normalize(value: unknown): unknown {
    if (typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:/.test(value))
        return new Date(value).toISOString();
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === "object")
        return Object.fromEntries(
            Object.entries(value).map(([key, entry]) => [
                key,
                normalize(entry),
            ]),
        );
    return value;
}
async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    try {
        const users = await db<
            { id: string }[]
        >`select id from public."User" order by id limit 10`;
        for (const { id } of users) {
            for (const limit of [1, 100]) {
                const direct = await readIncomeState(id, 1, limit);
                const [old] = await db<
                    { state: typeof direct }[]
                >`select public.income_state(${id},1,${limit}) as state`;
                for (const state of [direct, old.state])
                    state.references.employers.sort((a, b) =>
                        a.id < b.id ? -1 : 1,
                    );
                assert.deepEqual(
                    normalize(direct),
                    normalize(old.state),
                    "Income configuration must preserve response parity",
                );
            }
            for (const provider of ["bank", "stripe"] as const) {
                const q = {
                    from: "2026-09-01",
                    to: "2026-10-09",
                    provider,
                    mode: "live" as const,
                    page: 1,
                    limit: 100,
                };
                const direct = await readIncomeReceipts(id, q);
                const [old] = await db<
                    { state: typeof direct }[]
                >`select public.income_receipts(${id},${q.from}::date,${q.to}::date,${provider},null,1,100,'live') as state`;
                assert.deepEqual(
                    normalize(direct),
                    normalize(old.state),
                    `${provider} receipts must preserve classifications and totals`,
                );
            }
        }
        const rollback = Symbol("rollback income fixtures");
        let verified = false;
        try {
            await inTransaction(async (sql) => {
                const user = `test-income-${randomUUID()}`,
                    other = `test-income-${randomUUID()}`;
                for (const id of [user, other])
                    await sql`insert into public."User"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
                const employment: EmploymentInput = {
                    employer: {
                        legalName: "Fixture employer",
                        abn: null,
                        domain: null,
                    },
                    type: "full",
                    status: "employed",
                    startDate: "2026-01-01",
                    resignDate: null,
                    endDate: null,
                    annualSalary: 100000.01,
                    netPay: 3000.12,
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
                    linkedAccountId: null,
                };
                const create: IncomeCommand = {
                    action: "employment.create",
                    requestId: randomUUID(),
                    employment,
                };
                const result = await writeIncomeInTransaction(
                    sql,
                    user,
                    create,
                );
                assert.deepEqual(
                    await writeIncomeInTransaction(sql, user, create),
                    result,
                );
                await assert.rejects(
                    () =>
                        writeIncomeInTransaction(sql, user, {
                            ...create,
                            employment: { ...employment, netPay: 3001 },
                        }),
                    /request key/,
                );
                const [saved] = await sql<
                    { salary: string; pay: string; weekday: number }[]
                >`select annual_salary as salary,net_pay as pay,pay_day_of_week as weekday from public.employment where id=${result.id}`;
                assert.deepEqual(saved, {
                    salary: "100000.01",
                    pay: "3000.12",
                    weekday: 0,
                });
                await assert.rejects(
                    () =>
                        writeIncomeInTransaction(sql, other, {
                            action: "employment.update",
                            id: result.id,
                            employment,
                            requestId: randomUUID(),
                        }),
                    /Employment is unavailable/,
                );
                await assert.rejects(
                    () =>
                        sql.savepoint((tx) =>
                            writeIncomeInTransaction(tx, other, {
                                action: "rule.create",
                                requestId: randomUUID(),
                                rule: {
                                    name: "Foreign job",
                                    provider: "bank",
                                    field: "description",
                                    metadataKey: null,
                                    match: "contains",
                                    pattern: "salary",
                                    connectionId: null,
                                    accountId: null,
                                    target: {
                                        type: "employment",
                                        id: result.id,
                                    },
                                    enabled: true,
                                },
                            }),
                        ),
                    /Income target is unavailable/,
                );
                await assert.rejects(
                    () =>
                        sql.savepoint((tx) =>
                            writeIncomeInTransaction(tx, user, {
                                action: "rental.create",
                                requestId: randomUUID(),
                                rental: {
                                    name: "Foreign property",
                                    propertyId: "missing",
                                    amount: 500,
                                    currency: "AUD",
                                    frequency: "week",
                                    startDate: "2026-01-01",
                                    endDate: null,
                                    nextDue: "2026-10-01",
                                    linkedAccountId: null,
                                },
                            }),
                        ),
                    /Property is unavailable/,
                );
                const [shared] = await sql<
                    { id: string }[]
                >`insert into public.employer(legal_name) values('Shared fixture') returning id`;
                await sql`update public.employment set employer=${shared.id} where id=${result.id}`;
                await writeIncomeInTransaction(sql, user, {
                    action: "employment.update",
                    id: result.id,
                    requestId: randomUUID(),
                    employment: {
                        ...employment,
                        employer: {
                            id: shared.id,
                            legalName: "Private renamed employer",
                            abn: null,
                            domain: null,
                        },
                    },
                });
                const [unchanged] = await sql<
                    { name: string }[]
                >`select legal_name as name from public.employer where id=${shared.id}`;
                assert.equal(
                    unchanged.name,
                    "Shared fixture",
                    "Editing shared employers must fork a private record",
                );
                const [own] = await sql<
                    { user: string; name: string }[]
                >`select m."user",m.legal_name as name from public.employer m join public.employment e on e.employer=m.id where e.id=${result.id}`;
                assert.deepEqual(own, {
                    user,
                    name: "Private renamed employer",
                });
                await writeIncomeInTransaction(sql, user, {
                    action: "preference.weekStart",
                    requestId: randomUUID(),
                    startOfWeek: 0,
                });
                const [pref] = await sql<
                    { start_of_week: number }[]
                >`select start_of_week from public.user_preferences where "user"=${user}`;
                assert.equal(pref.start_of_week, 0);
                await writeIncomeInTransaction(sql, user, {
                    action: "employment.archive",
                    id: result.id,
                    requestId: randomUUID(),
                });
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        const [{ count }] = await db<
            { count: number }[]
        >`select count(*)::int as count from public."User" where id like 'test-income-%'`;
        assert.equal(count, 0);
        console.log(
            `Verified income and bank/Stripe receipt parity for ${users.length} owner(s), ownership, idempotency, shared employer isolation, decimal amounts and Monday=0; fixtures rolled back.`,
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
