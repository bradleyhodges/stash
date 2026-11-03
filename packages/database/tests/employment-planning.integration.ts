/** Exercise production writes and DTOs inside a transaction that always rolls back. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { employmentInputSchema } from "@repo/shared/income/schemas";
import type { EmploymentInput } from "@repo/shared/income/types";
import { employmentDto } from "../income/read";
import { writeIncomeInTransaction } from "../income/write";
import { inTransaction, transactionClient } from "../transaction";
import type { Tables } from "../types/supabase";

const planning = {
    proRataCasualHours: 38.5,
    proRataCasualUnit: "hour",
    proRataCasualPeriod: "fortnight",
    salarySacrificeAmount: 125.51,
    salarySacrificeFrequency: "2w",
    voluntarySuperAmount: 4000.25,
} as const;
const employment: EmploymentInput = {
    employer: { legalName: "Planning test employer", abn: null, domain: null },
    type: "self_employed",
    status: "employed",
    startDate: "2026-01-01",
    resignDate: null,
    endDate: null,
    annualSalary: 100000,
    netPay: null,
    nextPayDate: "2026-10-30",
    currency: "AUD",
    payFrequency: "2w",
    payDayOfWeek: 4,
    payDayOfMonth: null,
    secondPayDayOfMonth: null,
    annualBonusAmount: null,
    annualBonusPercent: 5,
    bonusFrequency: "annum",
    superPercent: 12,
    claimTaxFreeThreshold: false,
    linkedAccountId: null,
};

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    const rollback = Symbol("rollback employment planning fixtures");
    let verified = false;
    try {
        assert.equal(
            employmentInputSchema.safeParse({ ...employment, ...planning })
                .success,
            true,
        );
        for (const invalid of [
            { salarySacrificeAmount: -1 },
            { salarySacrificeAmount: 0 },
            { salarySacrificeAmount: 1.001 },
            { salarySacrificeFrequency: null },
            {
                salarySacrificeAmount: null,
                salarySacrificeFrequency: undefined,
            },
            { voluntarySuperAmount: -1 },
            { voluntarySuperAmount: 1.001 },
            { proRataCasualHours: 38.55 },
            { proRataCasualUnit: null },
            { proRataCasualPeriod: "year" },
            {
                proRataCasualHours: null,
                proRataCasualUnit: undefined,
                proRataCasualPeriod: undefined,
            },
        ])
            assert.equal(
                employmentInputSchema.safeParse({
                    ...employment,
                    ...planning,
                    ...invalid,
                }).success,
                false,
            );
        await inTransaction(async (sql) => {
            const user = `test-planning-${randomUUID()}`;
            const other = `test-planning-${randomUUID()}`;
            for (const id of [user, other])
                await sql`insert into stash."user"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
            const command = {
                action: "employment.create" as const,
                requestId: randomUUID(),
                employment: { ...employment, ...planning },
            };
            const result = await writeIncomeInTransaction(sql, user, command);
            assert.deepEqual(
                await writeIncomeInTransaction(sql, user, command),
                result,
                "Retries reuse the original write",
            );
            async function read() {
                const [record] = await sql<
                    { row: Tables<"employment"> }[]
                >`select to_jsonb(e) as row from stash.employment e where id=${result.id}`;

                return employmentDto(record.row, []);
            }
            const saved = await read();
            for (const [key, value] of Object.entries(planning))
                assert.equal(saved[key as keyof typeof planning], value);
            assert.equal(saved.type, "self_employed");
            assert.equal(saved.annualBonusPercent, 5);
            assert.equal(saved.claimTaxFreeThreshold, false);
            const update = (input: EmploymentInput, owner = user) =>
                writeIncomeInTransaction(sql, owner, {
                    action: "employment.update",
                    requestId: randomUUID(),
                    id: result.id,
                    employment: input,
                });
            await update(employment);
            assert.equal(
                (await read()).salarySacrificeAmount,
                planning.salarySacrificeAmount,
                "Older clients preserve new fields",
            );
            const edited = {
                ...employment,
                ...planning,
                proRataCasualHours: 3.5,
                proRataCasualUnit: "day" as const,
                voluntarySuperAmount: 500.75,
            };
            await update(edited);
            assert.equal((await read()).proRataCasualUnit, "day");
            assert.equal((await read()).voluntarySuperAmount, 500.75);
            await assert.rejects(
                () => update(edited, other),
                /Employment is unavailable/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(
                        (tx) =>
                            tx`update stash.employment set au_salary_sacrifice_frequency=null where id=${result.id}`,
                    ),
                /employment_salary_sacrifice_plan/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(
                        (tx) =>
                            tx`update stash.employment set pro_rata_casual_unit=null where id=${result.id}`,
                    ),
                /employment_pro_rata_plan/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(
                        (tx) =>
                            tx`update stash.employment set au_voluntary_super_amount=-1 where id=${result.id}`,
                    ),
                /employment_voluntary_super_plan/,
            );
            await update({
                ...employment,
                proRataCasualHours: null,
                proRataCasualUnit: null,
                proRataCasualPeriod: null,
                salarySacrificeAmount: null,
                salarySacrificeFrequency: null,
                voluntarySuperAmount: null,
            });
            const cleared = await read();
            for (const key of Object.keys(planning))
                assert.equal(cleared[key as keyof typeof planning], null);
            verified = true;
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await db.end();
    }
    assert.equal(verified, true);
    console.log(
        "Employment planning: schemas, create, edit, DTO, null clearing, legacy clients, ownership, retries, and constraints verified; fixtures rolled back.",
    );
}

void main();
