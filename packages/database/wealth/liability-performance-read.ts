import "server-only";
import { collectRows, queryTimeout } from "../query";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import { readBankAccounts } from "./accounts";
import { liabilityDto } from "./read";
import { wealthToday } from "./snapshots";
import type { Liability } from "./types";

export interface LiabilityPerformanceLoan extends Liability {
    /** Annual percentage rate; null means unavailable, distinct from a genuine zero. */
    configuredInterestRate: number | null;
    paymentFrequencyKnown: boolean;
}

export interface LiabilityPerformanceInputs {
    asOf: string;
    loans: LiabilityPerformanceLoan[];
    observations: Array<{
        liabilityId: string;
        date: string;
        balance: number | null;
        interestRate: number | null;
    }>;
    payments: Array<{
        liabilityId: string;
        date: string;
        principal: number;
        interest: number;
        fees: number;
    }>;
    monthlyExtras: Record<string, number>;
}

/** Complete owner-scoped inputs, independent of the liabilities page's pagination. */
export async function readLiabilityPerformanceInputs(
    userId: string,
    client?: SupabaseClient,
): Promise<LiabilityPerformanceInputs> {
    const db = client ?? (await createSupabaseServiceClient());
    const asOf = wealthToday();
    const [loans, accounts, observations, payments, assignments] =
        await Promise.all([
            collectRows((from, to) =>
                db
                    .from("liability")
                    .select("*")
                    .eq("user", userId)
                    .is("deleted_at", null)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout()),
            ),
            readBankAccounts(userId, db),
            collectRows(
                (from, to) =>
                    db
                        .from("liability_observation")
                        .select(
                            "id,liability_id,currency,date,observed_at,balance,interest_rate",
                        )
                        .eq("user", userId)
                        .lte("date", asOf)
                        .order("date")
                        .order("observed_at")
                        .order("id")
                        .range(from, to)
                        .abortSignal(queryTimeout()),
                50000,
            ),
            collectRows(
                (from, to) =>
                    db
                        .from("liability_payment")
                        .select("id,liability_id,date,principal,interest,fees")
                        .eq("user", userId)
                        .lte("date", asOf)
                        .order("date")
                        .order("id")
                        .range(from, to)
                        .abortSignal(queryTimeout()),
                50000,
            ),
            collectRows((from, to) =>
                db
                    .from("budget_assignment")
                    .select("source_key,extra_monthly_payment")
                    .eq("user", userId)
                    .like("source_key", "liability:%")
                    .order("source_key")
                    .range(from, to)
                    .abortSignal(queryTimeout()),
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
}
