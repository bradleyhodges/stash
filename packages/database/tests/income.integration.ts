/** Live verification compares cached reads; all write fixtures are rolled back. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
    incomeReceiptsSchema,
    incomeStateSchema,
} from "@repo/shared/income/schemas";
import type { EmploymentInput, IncomeCommand } from "@repo/shared/income/types";
import { fromPublicId } from "@repo/shared/records/identifiers";
import {
    RECORD_PATHS,
    type RecordKind,
    recordHref,
    recordResourceKind,
} from "@repo/shared/records/links";
import { readIncomeState } from "../income/read";
import { readIncomeReceipts } from "../income/receipts";
import { writeIncomeInTransaction } from "../income/write";
import { inTransaction, transactionClient } from "../transaction";

function assertNavigation(value: unknown): void {
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if (typeof record.href === "string" && typeof record.id === "string") {
        const kind = (Object.keys(RECORD_PATHS) as RecordKind[]).find((type) =>
            record.href?.toString().startsWith(`${RECORD_PATHS[type]}/`),
        );
        assert.ok(kind, "Income records must use known navigation paths");
        assert.equal(record.href, recordHref(kind, record.id));
        if (typeof record.type === "string" && record.type in RECORD_PATHS) {
            assert.equal(record.type, kind);
            assert.doesNotThrow(() =>
                fromPublicId(recordResourceKind(kind), record.id as string),
            );
        }
    }
    for (const child of Object.values(value)) assertNavigation(child);
}
async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    try {
        const users = await db<
            { id: string }[]
        >`select id from stash."user" order by id limit 10`;
        for (const { id } of users) {
            const payDates = new Map(
                (
                    await db<{ id: string; next_pay_date: string | null }[]>`
                    select id,next_pay_date from stash.employment where "user"=${id}`
                ).map((employment) => [
                    employment.id,
                    employment.next_pay_date,
                ]),
            );
            for (const limit of [1, 100]) {
                const direct = await readIncomeState(id, 1, limit);
                assertNavigation(direct);
                for (const employment of [
                    ...direct.employments,
                    ...direct.references.employments,
                ]) {
                    assert.ok(employment.links);
                    assert.equal(
                        employment.nextPayDate,
                        payDates.get(employment.id),
                    );
                }
                for (const rental of [
                    ...direct.rentals,
                    ...direct.references.rentals,
                ])
                    assert.ok(rental.links);
                for (const rule of direct.rules) assert.ok(rule.links);
                incomeStateSchema.parse(direct);
                for (const rows of [
                    direct.employments,
                    direct.rentals,
                    direct.rules,
                ])
                    assert.ok(rows.length <= limit);
                for (const employment of direct.employments)
                    assert.ok(
                        payDates.has(employment.id),
                        "Employment must belong to this owner",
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
                assertNavigation(direct);
                for (const receipt of direct.receipts) assert.ok(receipt.links);
                incomeReceiptsSchema.parse(direct);
                assert.equal(direct.filter.provider, provider);
                assert.ok(direct.receipts.length <= q.limit);
                for (const receipt of direct.receipts)
                    assert.equal(receipt.source.provider, provider);
            }
        }
        const rollback = Symbol("rollback income fixtures");
        let verified = false;
        try {
            await inTransaction(async (sql) => {
                const user = `test-income-${randomUUID()}`,
                    other = `test-income-${randomUUID()}`;
                for (const id of [user, other])
                    await sql`insert into stash."user"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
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
                >`select annual_salary as salary,net_pay as pay,pay_day_of_week as weekday from stash.employment where id=${result.id}`;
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
                                    propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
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
                >`insert into stash.employer(legal_name) values('Shared fixture') returning id`;
                await sql`update stash.employment set employer=${shared.id} where id=${result.id}`;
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
                >`select legal_name as name from stash.employer where id=${shared.id}`;
                assert.equal(
                    unchanged.name,
                    "Shared fixture",
                    "Editing shared employers must fork a private record",
                );
                const [own] = await sql<
                    { user: string; name: string }[]
                >`select m."user",m.legal_name as name from stash.employer m join stash.employment e on e.employer=m.id where e.id=${result.id}`;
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
                >`select start_of_week from stash.user_preferences where "user"=${user}`;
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
        >`select count(*)::int as count from stash."user" where id like 'test-income-%'`;
        assert.equal(count, 0);
        console.log(
            `Verified income and bank/Stripe receipt contracts for ${users.length} owner(s), ownership, idempotency, shared employer isolation, decimal amounts and Monday=0; fixtures rolled back.`,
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
