import {
    type BankLoanTerms,
    type Frequency,
    LOAN_SYNCED_FIELDS,
    type LoanSyncedField,
} from "@repo/shared/wealth/types";
import { z } from "zod/v4";

const MAXIMUM_BANK_DECIMAL = 1e12;

const REPAYMENT_FREQUENCIES: Record<string, Frequency> = {
    P1W: "week",
    P2W: "fortnight",
    P1M: "month",
    P3M: "quarter",
    P1Y: "year",
};

const object = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};

const decimal = (
    value: unknown,
    maximum: number = MAXIMUM_BANK_DECIMAL,
): number | undefined => {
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

const date = (value: unknown): string | undefined => {
    const result = z.iso.date().safeParse(value);

    return result.success ? result.data : undefined;
};

/** Keeps cent precision while accounting for the floating-point representation of provider values. */
const money = (value: unknown): number | undefined => {
    const result = decimal(value);

    return result !== undefined &&
        Math.abs(result * 100 - Math.round(result * 100)) <=
            Math.max(1e-7, Number.EPSILON * result * 100)
        ? result
        : undefined;
};

/** Card purchase rates can be repeated for balance transfers; distinct or tiered rates need user input. */
const fallbackRate = (rates: Record<string, unknown>[]): number | undefined => {
    const purchases = rates.filter((entry) => entry.rate_type === "PURCHASE");
    const candidates = purchases.length
        ? purchases
        : rates.filter(
              (entry) =>
                  entry.rate_type === "FIXED" || entry.rate_type === "VARIABLE",
          );
    if (
        candidates.some(
            (entry) =>
                entry.tiers != null &&
                (!Array.isArray(entry.tiers) || entry.tiers.length > 0),
        )
    )
        return undefined;
    const values = new Set(candidates.map((entry) => decimal(entry.rate, 1)));

    return values.size === 1 ? values.values().next().value : undefined;
};

/** Invalid individual fields stay unavailable; repayments require a supported cadence. */
export const parseBankLoanTerms = (
    payload: unknown,
    observedAt: string | null = null,
): BankLoanTerms | null => {
    const source = object(payload);
    const loan = object(source.loan_details);
    const result: BankLoanTerms = { observedAt };

    // Prefer the explicit provider rate over inferred purchase or loan rates
    const rates = Array.isArray(source.lending_rates)
        ? source.lending_rates.map(object)
        : [];
    const rate = decimal(source.lending_rate, 1) ?? fallbackRate(rates);
    if (rate !== undefined) result.interestRate = Math.round(rate * 1e10) / 1e8;

    const amount = money(loan.original_loan_amount);
    if (amount !== undefined) result.startBalance = amount;
    const start = date(loan.original_start_date);
    const end = date(loan.loan_end_date);
    if (start) result.startDate = start;
    if (end && (!start || end >= start)) result.endDate = end;
    const nextPaymentDate = date(loan.next_instalment_date);
    if (nextPaymentDate) result.nextPaymentDate = nextPaymentDate;

    // Apply a minimum payment only when the observation also gives its cadence
    const minimum = money(loan.min_instalment_amount);
    const frequency = REPAYMENT_FREQUENCIES[String(loan.repayment_frequency)];
    if (minimum !== undefined && frequency) {
        result.minimumPayment = minimum;
        result.frequency = frequency;
    }
    if (
        loan.repayment_type === "PRINCIPAL_AND_INTEREST" ||
        loan.repayment_type === "INTEREST_ONLY"
    )
        result.repaymentType = loan.repayment_type;

    // Report a lender rate type only when every matching rate agrees
    const matching = rates.filter(
        (entry) => rate !== undefined && decimal(entry.rate, 1) === rate,
    );
    const rateTypes = new Set(matching.map((entry) => entry.rate_type));
    const rateType =
        rateTypes.size === 1 ? rateTypes.values().next().value : undefined;
    if (rateType === "FIXED" || rateType === "VARIABLE")
        result.rateType = rateType;
    const purposes = new Set(rates.map((entry) => entry.loan_purpose));
    const purpose =
        purposes.size === 1 ? purposes.values().next().value : undefined;
    if (
        purpose === "OWNER_OCCUPIED" ||
        purpose === "INVESTMENT" ||
        purpose === "UNCONSTRAINED"
    )
        result.loanPurpose = purpose;

    return availableLoanFields(result).length ||
        nextPaymentDate ||
        result.loanPurpose
        ? result
        : null;
};

/** Minimum payment and frequency share one sync switch. */
export const availableLoanFields = (
    terms: BankLoanTerms | null | undefined,
): LoanSyncedField[] => {
    return terms
        ? LOAN_SYNCED_FIELDS.filter(
              (field) =>
                  terms[field] !== undefined &&
                  (field !== "minimumPayment" || terms.frequency !== undefined),
          )
        : [];
};

/** Only explicitly selected, valid bank fields can override saved manual terms. */
export const resolveLoanTerms = <T extends object>(
    saved: T,
    fields: readonly LoanSyncedField[],
    terms: BankLoanTerms | null | undefined,
): T => {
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

    // Keep the prior date pair if combining manual and bank terms would invert it
    if (dates.startDate && dates.endDate && dates.endDate < dates.startDate) {
        const prior = saved as T & {
            startDate?: string | null;
            endDate?: string | null;
        };
        dates.startDate = prior.startDate;
        dates.endDate = prior.endDate;
    }

    return result;
};
