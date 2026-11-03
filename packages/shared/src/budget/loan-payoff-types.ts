import type { Liability } from "../wealth/types";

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
