import { parseBankLoanTerms, resolveLoanTerms } from "../wealth/loan-terms";
import type { Liability } from "../wealth/types";
import { ANNUAL_PAYMENTS } from "./schedule";

export interface LoanPayoffDetails {
    balance: number | null;
    annualRate: number | null;
    rateSource: "bank" | "liability";
    rateType: string | null;
    repaymentType: string | null;
    kind: Liability["type"];
    minimumMonthlyPayment: number | null;
    minimumSource: "bank" | "liability";
    scheduledMonthlyPayment: number;
    scheduledAmount: number;
    originalAmount: number | null;
    loanEndDate: string | null;
    offsetEnabled: boolean;
    observedAt: string | null;
    balanceObservedAt: string | null;
    lender: string | null;
}
const object = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
const decimal = (value: unknown): number | null => {
    if (
        typeof value !== "number" &&
        (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value))
    )
        return null;
    const number = Number(value);

    return Number.isFinite(number) && number >= 0 && number <= 1e9
        ? number
        : null;
};
const lenderFrequencies: Record<string, number> = {
    P1W: 52,
    P2W: 26,
    P4W: 13,
    P1M: 12,
    P3M: 4,
    P6M: 2,
    P1Y: 1,
};

/** Provider loan decimals are major units; lending_rate is a fraction, unlike the liability's percentage. */
export function loanPayoffDetails(
    loan: Liability,
    payload: unknown,
    observedAt: string | null = null,
    configuredRate: number | null = loan.interestRate,
    lender: string | null = null,
): LoanPayoffDetails {
    const details = object(payload);
    const terms = object(details.loan_details);
    if (loan.syncedFields !== undefined) {
        const bank =
            loan.bankLoanTerms ?? parseBankLoanTerms(payload, observedAt);
        const effective = resolveLoanTerms(loan, loan.syncedFields, bank);
        const bankRate =
            loan.syncedFields.includes("interestRate") &&
            bank?.interestRate !== undefined;
        const bankMinimum =
            loan.syncedFields.includes("minimumPayment") &&
            bank?.minimumPayment !== undefined &&
            bank.frequency !== undefined;

        return {
            balance: effective.effectiveBalance,
            annualRate: bankRate
                ? effective.interestRate / 100
                : configuredRate === null
                  ? null
                  : configuredRate / 100,
            rateSource: bankRate ? "bank" : "liability",
            rateType: effective.rateType ?? null,
            repaymentType: effective.repaymentType ?? null,
            kind: effective.type,
            minimumMonthlyPayment:
                effective.minimumPayment > 0
                    ? (effective.minimumPayment *
                          ANNUAL_PAYMENTS[effective.frequency]) /
                      12
                    : null,
            minimumSource: bankMinimum ? "bank" : "liability",
            scheduledMonthlyPayment:
                (effective.minimumPayment *
                    ANNUAL_PAYMENTS[effective.frequency]) /
                12,
            scheduledAmount: effective.minimumPayment,
            originalAmount: effective.startBalance,
            loanEndDate: effective.endDate ?? null,
            offsetEnabled: terms.offset_account_enabled === true,
            observedAt,
            balanceObservedAt: effective.bankObservedAt,
            lender,
        };
    }
    const bankRate = decimal(details.lending_rate);
    const minimum = decimal(terms.min_instalment_amount);
    const frequency = lenderFrequencies[String(terms.repayment_frequency)];
    const rates = Array.isArray(details.lending_rates)
        ? details.lending_rates.map(object)
        : [];
    const rate =
        rates.find((row) => decimal(row.rate) === bankRate) ??
        (rates.length === 1 ? rates[0] : undefined);
    const maturity =
        typeof terms.loan_end_date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(terms.loan_end_date) &&
        Number.isFinite(Date.parse(terms.loan_end_date))
            ? terms.loan_end_date
            : null;

    return {
        balance: loan.effectiveBalance,
        annualRate:
            bankRate !== null && bankRate <= 1
                ? bankRate
                : configuredRate === null
                  ? null
                  : configuredRate / 100,
        rateSource: bankRate !== null && bankRate <= 1 ? "bank" : "liability",
        rateType: typeof rate?.rate_type === "string" ? rate.rate_type : null,
        repaymentType:
            typeof terms.repayment_type === "string"
                ? terms.repayment_type
                : null,
        kind: loan.type,
        minimumMonthlyPayment:
            minimum !== null
                ? frequency
                    ? (minimum * frequency) / 12
                    : null
                : loan.minimumPayment > 0
                  ? (loan.minimumPayment * ANNUAL_PAYMENTS[loan.frequency]) / 12
                  : null,
        minimumSource: minimum !== null ? "bank" : "liability",
        scheduledMonthlyPayment:
            (loan.minimumPayment * ANNUAL_PAYMENTS[loan.frequency]) / 12,
        scheduledAmount: loan.minimumPayment,
        originalAmount:
            decimal(terms.original_loan_amount) ?? loan.startBalance,
        loanEndDate: maturity,
        offsetEnabled: terms.offset_account_enabled === true,
        observedAt,
        balanceObservedAt: loan.bankObservedAt,
        lender,
    };
}

export interface PayoffPoint {
    date: string;
    balance: number;
}
export interface PayoffProjection {
    status: "paid-off" | "not-repaying" | "beyond-horizon";
    months: number | null;
    interest: number | null;
    totalPaid: number | null;
    payoffDate: string | null;
    points: PayoffPoint[];
}

function monthDate(asOf: string, month: number) {
    const date = new Date(`${asOf}T00:00:00Z`);
    const year = date.getUTCFullYear();
    const target = date.getUTCMonth() + month;
    const last = new Date(Date.UTC(year, target + 1, 0)).getUTCDate();

    return new Date(Date.UTC(year, target, Math.min(date.getUTCDate(), last)))
        .toISOString()
        .slice(0, 10);
}

/** Monthly estimate with cent-rounded interest, a partial final payment and a bounded 50-year horizon. */
export function projectLoanPayoff({
    balance,
    annualRate,
    monthlyPayment,
    asOf,
}: {
    balance: number;
    annualRate: number;
    monthlyPayment: number;
    asOf: string;
}): PayoffProjection {
    if (
        ![balance, annualRate, monthlyPayment].every(Number.isFinite) ||
        balance < 0 ||
        balance > 1e9 ||
        annualRate < 0 ||
        annualRate > 1 ||
        monthlyPayment <= 0 ||
        monthlyPayment > 2e9 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(asOf) ||
        !Number.isFinite(Date.parse(asOf))
    )
        throw new Error("Loan inputs are incomplete or invalid");
    let remaining = Math.round(balance * 100);
    const payment = Math.round(monthlyPayment * 100);
    if (!payment) throw new Error("Payment must be at least one cent");
    const points: PayoffPoint[] = [{ date: asOf, balance: remaining / 100 }];
    let interest = 0,
        paid = 0;
    const notRepaying =
        remaining > 0 && payment <= Math.round((remaining * annualRate) / 12);
    for (let month = 1; month <= 600 && remaining > 0; month++) {
        const charge = Math.round((remaining * annualRate) / 12);
        const instalment = Math.min(payment, remaining + charge);
        interest += charge;
        paid += instalment;
        remaining += charge - instalment;
        points.push({ date: monthDate(asOf, month), balance: remaining / 100 });
        if (!Number.isSafeInteger(remaining) || remaining > 1e12) break;
    }
    const repaid = remaining === 0;

    return {
        status: repaid
            ? "paid-off"
            : notRepaying
              ? "not-repaying"
              : "beyond-horizon",
        months: repaid ? points.length - 1 : null,
        interest: repaid ? interest / 100 : null,
        totalPaid: repaid ? paid / 100 : null,
        payoffDate: repaid ? (points.at(-1)?.date ?? asOf) : null,
        points,
    };
}
