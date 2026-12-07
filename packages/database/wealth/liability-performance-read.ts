import "server-only";

import type { Liability } from "@repo/shared/wealth/types";
import { queryResult, sql } from "../drizzle/query";
import { collectRows, queryTimeout } from "../query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import { readBankAccounts } from "./accounts";
import { liabilityDto } from "./read";
import { wealthToday } from "./snapshots";

export interface LiabilityPerformanceLoan extends Liability {
    /** Annual percentage rate; null means unavailable, distinct from a genuine zero. */
    configuredInterestRate: number | null;
    paymentFrequencyKnown: boolean;
}

export interface LiabilityPerformanceInputs {
    asOf: string;
    loans: LiabilityPerformanceLoan[];
    observations: {
        liabilityId: string;
        date: string;
        balance: number | null;
        interestRate: number | null;
    }[];
    payments: {
        liabilityId: string;
        date: string;
        principal: number;
        interest: number;
        fees: number;
    }[];
    monthlyExtras: Record<string, number>;
}

/** Complete owner-scoped inputs, independent of the liabilities page's pagination. */
export const readLiabilityPerformanceInputs = async (
    userId: string,
    client?: DatabaseClient,
): Promise<LiabilityPerformanceInputs> => {
    const db = client ?? (await createDatabaseClient());
    const asOf = wealthToday();
    const [loans, accounts, observations, payments, assignments] =
        await Promise.all([
            collectRows((from, to) =>
                queryResult<Tables<"liability">>(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t.* from stash."liability" t  where t."user" = ${userId} and t."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                    queryTimeout(),
                ),
            ),
            readBankAccounts(userId, db),
            collectRows(
                (from, to) =>
                    queryResult<
                        Pick<
                            Tables<"liability_observation">,
                            | "id"
                            | "liability_id"
                            | "currency"
                            | "date"
                            | "observed_at"
                            | "balance"
                            | "interest_rate"
                        >
                    >(
                        db,
                        sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."liability_id", t."currency", t."date", t."observed_at", t."balance", t."interest_rate" from stash."liability_observation" t  where t."user" = ${userId} and t."date" <= ${asOf} order by t."date" asc, t."observed_at" asc, t."id" asc limit ${to - from + 1} offset ${from}) q`,
                        queryTimeout(),
                    ),
                50000,
            ),
            collectRows(
                (from, to) =>
                    queryResult<
                        Pick<
                            Tables<"liability_payment">,
                            | "id"
                            | "liability_id"
                            | "date"
                            | "principal"
                            | "interest"
                            | "fees"
                        >
                    >(
                        db,
                        sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."liability_id", t."date", t."principal", t."interest", t."fees" from stash."liability_payment" t  where t."user" = ${userId} and t."date" <= ${asOf} order by t."date" asc, t."id" asc limit ${to - from + 1} offset ${from}) q`,
                        queryTimeout(),
                    ),
                50000,
            ),
            collectRows((from, to) =>
                queryResult<
                    Pick<
                        Tables<"budget_assignment">,
                        "source_key" | "extra_monthly_payment"
                    >
                >(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."source_key", t."extra_monthly_payment" from stash."budget_assignment" t  where t."user" = ${userId} and t."source_key" like ${"liability:%"} order by t."source_key" asc limit ${to - from + 1} offset ${from}) q`,
                    queryTimeout(),
                ),
            ),
        ]);
    const active = new Set(loans.map((loan) => loan.id));
    const currencies = new Map(loans.map((loan) => [loan.id, loan.currency]));
    const days = new Map<
        string,
        LiabilityPerformanceInputs["observations"][number]
    >();
    for (const row of observations) {
        if (
            !active.has(row.liability_id) ||
            currencies.get(row.liability_id) !== row.currency
        )
            continue;
        const key = `${row.liability_id}:${row.date}`;
        const day = days.get(key) ?? {
            liabilityId: row.liability_id,
            date: row.date,
            balance: null,
            interestRate: null,
        };
        if (row.balance !== null) day.balance = row.balance;
        if (row.interest_rate !== null) day.interestRate = row.interest_rate;
        days.set(key, day);
    }

    return {
        asOf,
        loans: loans.map((loan) => {
            const dto = liabilityDto(loan, accounts);
            const bank = accounts.find(
                (account) =>
                    account.id === loan.linked_account &&
                    account.currency === loan.currency,
            )?.loanTerms;
            const bankRate = dto.syncedFields?.includes("interestRate")
                ? bank?.interestRate
                : undefined;
            const bankFrequency = dto.syncedFields?.includes("minimumPayment")
                ? bank?.frequency
                : undefined;

            return {
                ...dto,
                configuredInterestRate:
                    bankRate ??
                    loan.wealth_interest_rate ??
                    loan.interest_rate_annum,
                paymentFrequencyKnown:
                    bankFrequency !== undefined ||
                    [
                        "week",
                        "fortnight",
                        "month",
                        "two-months",
                        "quarter",
                        "year",
                    ].includes(loan.wealth_frequency ?? "") ||
                    ["week", "fortnight", "month", "annum"].includes(
                        loan.min_payment_freq ?? "",
                    ),
            };
        }),
        observations: [...days.values()],
        payments: payments
            .filter((payment) => active.has(payment.liability_id))
            .map((payment) => ({
                liabilityId: payment.liability_id,
                date: payment.date,
                principal: payment.principal,
                interest: payment.interest,
                fees: payment.fees,
            })),
        monthlyExtras: Object.fromEntries(
            assignments.flatMap((assignment) => {
                const id = assignment.source_key.slice("liability:".length);

                return active.has(id)
                    ? [[id, assignment.extra_monthly_payment]]
                    : [];
            }),
        ),
    };
};
