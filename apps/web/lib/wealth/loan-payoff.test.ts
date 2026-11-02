import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { budgetEditorItemSchema } from "@repo/database/budget/editor-schemas";
import {
    loanPayoffDetails,
    projectLoanPayoff,
} from "@repo/database/budget/loan-payoff";
import type { Liability } from "@repo/database/wealth/types";
import { describe, expect, it } from "vitest";

import {
    createBudgetDraft,
    draftChanged,
    previewBudgetDraft,
    setDraftItem,
} from "./budget-editor";
import { budgetPayoffComparison, payoffUnavailable } from "./budget-payoff";

const loan: Liability = {
    id: "00000000000000000000000001",
    name: "Loan",
    type: "mortgage",
    currency: "AUD",
    startBalance: 201660.98,
    currentBalance: 180000,
    effectiveBalance: 180000,
    interestRate: 6.24,
    minimumPayment: 1454,
    frequency: "month",
    linkedAccountId: null,
    balanceSource: "manual",
    bankObservedAt: null,
    bankFreshness: null,
};
const details = {
    lending_rate: "0.0629",
    lending_rates: [{ rate_type: "VARIABLE" }],
    loan_details: {
        repayment_type: "PRINCIPAL_AND_INTEREST",
        min_instalment_amount: "1183.48",
        repayment_frequency: "P1M",
        loan_end_date: "2051-05-31",
        original_loan_amount: "201660.98",
        offset_account_enabled: true,
    },
};

describe("loan payoff estimates", () => {
    it("holds chart axes and saved comparisons steady while proposed payments change", () => {
        const data = loanPayoffDetails(loan, details);
        const before = budgetPayoffComparison(data, 100, 100, "2026-10-13");
        const after = budgetPayoffComparison(data, 100, 300, "2026-10-13");
        expect(after.horizon).toBe(before.horizon);
        expect(after.ceiling).toBe(before.ceiling);
        expect(after.saved).toEqual(before.saved);
        expect(after.proposed?.months).toBeLessThan(
            Number(before.proposed?.months),
        );
        for (const suggestion of after.suggestions) {
            expect(suggestion.payment).toBeCloseTo(
                data.scheduledMonthlyPayment + suggestion.extra,
                2,
            );
            expect(suggestion.extra).toBeGreaterThan(100);
        }
    });
    it("withholds amortization forecasts for interest-only, revolving and incomplete loans", () => {
        const data = loanPayoffDetails(loan, details);
        for (const incomplete of [
            { ...data, repaymentType: "INTEREST_ONLY" },
            { ...data, kind: "credit" as const },
            { ...data, balance: null },
            { ...data, annualRate: null },
        ]) {
            expect(payoffUnavailable(incomplete)).toBeTruthy();
            const comparison = budgetPayoffComparison(
                incomplete,
                0,
                200,
                "2026-10-13",
            );
            expect(comparison.proposed).toBeNull();
            expect(comparison.minimum).toBeNull();
        }
        expect(
            budgetPayoffComparison(
                { ...data, minimumMonthlyPayment: null },
                0,
                200,
                "2026-10-13",
            ).minimum,
        ).toBeNull();
    });
    it("updates a fortnightly budget and savings once, preserving the source payment and cancellation", () => {
        const base = allocateBudget(
            composeBudgetPlan(
                {
                    budgets: [
                        {
                            id: "00000000000000000000000002",
                            name: "Income",
                            direction: "income",
                            currency: "AUD",
                            amount: 5000,
                            frequency: "month",
                            nextDue: "2026-10-01",
                        },
                    ],
                    employments: [],
                    rentals: [],
                    liabilities: [
                        {
                            ...loan,
                            minimumPayment: 500,
                            frequency: "fortnight",
                        },
                    ],
                },
                "2026-10-13",
            ),
            [],
            [
                {
                    id: "00000000000000000000000003",
                    name: "Savings",
                    preset: "custom",
                    mode: "remainder",
                    amount: 0,
                    enabled: true,
                    accountId: null,
                    goalId: null,
                },
            ],
            [],
            [],
        );
        const draft = createBudgetDraft(base);
        const item = draft.items.find((item) =>
            item.sourceKey.startsWith("liability:"),
        );
        if (!item) throw new Error("Missing loan fixture");
        const next = setDraftItem(draft, { ...item, extraMonthlyPayment: 260 });
        const preview = previewBudgetDraft(next);
        expect(
            preview.entries.find((row) => row.source === "liability")?.amount,
        ).toBe(620);
        expect(preview.monthlyExpenses).toBeCloseTo(
            base.monthlyExpenses + 260,
            2,
        );
        expect(preview.annualExpenses).toBe(base.annualExpenses + 3120);
        expect(preview.allocations[0].monthlyAmount).toBeCloseTo(
            Number(base.allocations[0].monthlyAmount) - 260,
            2,
        );
        const reloaded = previewBudgetDraft(createBudgetDraft(preview));
        expect(reloaded.monthlyExpenses).toBe(preview.monthlyExpenses);
        expect(draftChanged(next)).toBe(true);
        expect(draftChanged(draft)).toBe(false);
        expect(previewBudgetDraft(draft).monthlyExpenses).toBe(
            base.monthlyExpenses,
        );
        expect(
            preview.entries.find((row) => row.source === "liability")?.loan
                ?.scheduledAmount,
        ).toBe(500);
    });
    it("validates top-ups at the API boundary and keeps older inputs compatible", () => {
        const item = {
            sourceKey: `liability:${loan.id}`,
            category: "Loan repayments",
            merchant: "",
            accountId: null,
            fundingSourceKey: null,
            priority: "essential",
        };
        expect(budgetEditorItemSchema.safeParse(item).success).toBe(true);
        for (const extraMonthlyPayment of [-1, NaN, 0.001, 1e9 + 1])
            expect(
                budgetEditorItemSchema.safeParse({
                    ...item,
                    extraMonthlyPayment,
                }).success,
            ).toBe(false);
        expect(
            budgetEditorItemSchema.safeParse({
                ...item,
                extraMonthlyPayment: 100,
            }).success,
        ).toBe(true);
        expect(
            budgetEditorItemSchema.safeParse({
                ...item,
                sourceKey: `budget:${loan.id}`,
                extraMonthlyPayment: 100,
            }).success,
        ).toBe(false);
    });
    it("keeps the lender minimum, current balance and configured payment distinct", () => {
        const data = loanPayoffDetails(loan, details, "2026-10-13T00:00:00Z");
        expect(data.balance).toBe(180000);
        expect(data.originalAmount).toBe(201660.98);
        expect(data.annualRate).toBe(0.0629);
        expect(data.minimumMonthlyPayment).toBe(1183.48);
        expect(data.scheduledMonthlyPayment).toBe(1454);
        expect(data.rateType).toBe("VARIABLE");
        expect(data.loanEndDate).toBe("2051-05-31");
    });
    it("normalizes known lender cadences but never invents an unknown cadence", () => {
        const raw = {
            ...details,
            loan_details: {
                ...details.loan_details,
                min_instalment_amount: "100",
                repayment_frequency: "P2W",
            },
        };
        expect(loanPayoffDetails(loan, raw).minimumMonthlyPayment).toBeCloseTo(
            (100 * 26) / 12,
        );
        raw.loan_details.repayment_frequency = "unknown";
        expect(loanPayoffDetails(loan, raw).minimumMonthlyPayment).toBeNull();
    });
    it("handles zero interest, a partial final payment and calendar month ends", () => {
        const result = projectLoanPayoff({
            balance: 1050,
            annualRate: 0,
            monthlyPayment: 100,
            asOf: "2026-01-31",
        });
        expect(result.months).toBe(11);
        expect(result.interest).toBe(0);
        expect(result.totalPaid).toBe(1050);
        expect(result.points[1].date).toBe("2026-02-28");
        expect(result.points[2].date).toBe("2026-03-31");
        expect(result.points.at(-1)?.balance).toBe(0);
    });
    it("reduces term and total interest with higher payments", () => {
        const input = {
            balance: 180000,
            annualRate: 0.0629,
            asOf: "2026-10-13",
        };
        const minimum = projectLoanPayoff({
            ...input,
            monthlyPayment: 1183.48,
        });
        const faster = projectLoanPayoff({ ...input, monthlyPayment: 1500 });
        expect(faster.months).toBeLessThan(Number(minimum.months));
        expect(faster.interest).toBeLessThan(Number(minimum.interest));
        expect(faster.totalPaid).toBeCloseTo(
            180000 + Number(faster.interest),
            2,
        );
    });
    it("does not promise payoff or finite lifetime interest below monthly interest", () => {
        const result = projectLoanPayoff({
            balance: 180000,
            annualRate: 0.0629,
            monthlyPayment: 617,
            asOf: "2026-10-13",
        });
        expect(result.status).toBe("not-repaying");
        expect(result.months).toBeNull();
        expect(result.interest).toBeNull();
        expect(result.points[1].balance).toBeGreaterThan(180000);
        expect(result.points.length).toBeLessThanOrEqual(601);
    });
    it("rejects invalid numbers and missing balances instead of treating them as zero", () => {
        expect(() =>
            projectLoanPayoff({
                balance: NaN,
                annualRate: 0.06,
                monthlyPayment: 100,
                asOf: "2026-10-13",
            }),
        ).toThrow();
        expect(
            loanPayoffDetails({ ...loan, effectiveBalance: null }, details)
                .balance,
        ).toBeNull();
        expect(
            loanPayoffDetails(
                loan,
                { ...details, lending_rate: "" },
                null,
                null,
            ).annualRate,
        ).toBeNull();
    });
});
