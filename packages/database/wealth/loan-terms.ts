import { z } from "zod/v4";
import {
    type BankLoanTerms,
    type Frequency,
    LOAN_SYNCED_FIELDS,
    type LoanSyncedField,
} from "./types";

const object = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
const decimal = (value: unknown, maximum = 1e12): number | undefined => {
    if (
        typeof value !== "number" &&
        (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value))
    )
        return undefined;
    const result = Number(value);
    return Number.isFinite(result) && result >= 0 && result <= maximum
        ? result
        : undefined;
};
const date = (value: unknown) => {
    const result = z.iso.date().safeParse(value);
    return result.success ? result.data : undefined;
};
const money = (value: unknown) => {
    const result = decimal(value);
    return result !== undefined &&
        Math.abs(result * 100 - Math.round(result * 100)) <=
            Math.max(1e-7, Number.EPSILON * result * 100)
        ? result
        : undefined;
};
const frequencies: Record<string, Frequency> = {
    P1W: "week",
    P2W: "fortnight",
    P1M: "month",
    P3M: "quarter",
    P1Y: "year",
};

/** Invalid individual fields stay unavailable; repayments require a supported cadence. */
export function parseBankLoanTerms(
    payload: unknown,
    observedAt: string | null = null,
): BankLoanTerms | null {
    const source = object(payload),
        loan = object(source.loan_details);
    const result: BankLoanTerms = { observedAt };
    const rate = decimal(source.lending_rate, 1);
    if (rate !== undefined) result.interestRate = Math.round(rate * 1e10) / 1e8;
    const amount = money(loan.original_loan_amount);
    if (amount !== undefined) result.startBalance = amount;
    const start = date(loan.original_start_date),
        end = date(loan.loan_end_date);
    if (start) result.startDate = start;
    if (end && (!start || end >= start)) result.endDate = end;
    const minimum = money(loan.min_instalment_amount),
        frequency = frequencies[String(loan.repayment_frequency)];
    if (minimum !== undefined && frequency) {
        result.minimumPayment = minimum;
        result.frequency = frequency;
    }
    if (
        loan.repayment_type === "PRINCIPAL_AND_INTEREST" ||
        loan.repayment_type === "INTEREST_ONLY"
    )
        result.repaymentType = loan.repayment_type;
    const rates = Array.isArray(source.lending_rates)
        ? source.lending_rates.map(object)
        : [];
    const matching =
        rates.find(
            (entry) => rate !== undefined && decimal(entry.rate, 1) === rate,
        ) ?? (rates.length === 1 ? rates[0] : undefined);
    if (matching?.rate_type === "FIXED" || matching?.rate_type === "VARIABLE")
        result.rateType = matching.rate_type;
    return availableLoanFields(result).length ? result : null;
}

/** Minimum payment and frequency share one sync switch. */
export function availableLoanFields(
    terms: BankLoanTerms | null | undefined,
): LoanSyncedField[] {
    return terms
        ? LOAN_SYNCED_FIELDS.filter(
              (field) =>
                  terms[field] !== undefined &&
                  (field !== "minimumPayment" || terms.frequency !== undefined),
          )
        : [];
}

/** Only explicitly selected, valid bank fields can override saved manual terms. */
export function resolveLoanTerms<T extends object>(
    saved: T,
    fields: readonly LoanSyncedField[],
    terms: BankLoanTerms | null | undefined,
): T {
    const result = { ...saved };
    for (const field of availableLoanFields(terms)) {
        if (!fields.includes(field) || !terms) continue;
        Object.assign(result, { [field]: terms[field] });
        if (field === "minimumPayment")
            Object.assign(result, { frequency: terms.frequency });
    }
    const dates = result as T & {
        startDate?: string | null;
        endDate?: string | null;
    };
    if (dates.startDate && dates.endDate && dates.endDate < dates.startDate) {
        const prior = saved as T & {
            startDate?: string | null;
            endDate?: string | null;
        };
        dates.startDate = prior.startDate;
        dates.endDate = prior.endDate;
    }
    return result;
}
