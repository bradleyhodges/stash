import { createHash } from "node:crypto";

import {
    composeBudgetPlan,
    type PlanInputs,
} from "@repo/database/budget/compose";
import {
    calendarCoverage,
    planOccurrences,
} from "@repo/database/budget/schedule";
import type { Employment } from "@repo/database/income/types";
import type { Budget, Liability } from "@repo/database/wealth/types";
import { describe, expect, it } from "vitest";

const testId = (seed: string) =>
    `0${createHash("sha256").update(seed).digest("hex").slice(0, 25).toUpperCase()}`;

const job: Employment = {
    id: testId("job"),
    employerId: testId("employer"),
    employerName: "Example employer",
    employer: null,
    type: "full",
    status: "employed",
    startDate: "2026-01-01",
    endDate: null,
    resignDate: null,
    annualSalary: 105000,
    netPay: 3000,
    nextPayDate: "2026-10-02",
    currency: "AUD",
    payFrequency: "2w",
    payDayOfWeek: null,
    payDayOfMonth: null,
    secondPayDayOfMonth: null,
    annualBonusAmount: 7500,
    annualBonusPercent: null,
    bonusFrequency: "annum",
    superPercent: 12,
    claimTaxFreeThreshold: true,
    linkedAccountId: testId("everyday"),
};
const loan: Liability = {
    id: testId("loan"),
    name: "Variable mortgage",
    type: "mortgage",
    currency: "AUD",
    startBalance: 100000,
    currentBalance: 90000,
    interestRate: 6,
    minimumPayment: 500,
    frequency: "fortnight",
    nextPaymentDate: "2026-10-02",
    linkedAccountId: null,
    balanceSource: "manual",
    effectiveBalance: 90000,
    bankFreshness: null,
    bankObservedAt: null,
};
const budget: Budget = {
    id: testId("bill"),
    name: "Insurance",
    direction: "expense",
    currency: "AUD",
    amount: 1200,
    frequency: "year",
    nextDue: "2027-01-01",
};
const inputs = (overrides: Partial<PlanInputs> = {}): PlanInputs => ({
    budgets: [budget],
    employments: [job],
    liabilities: [loan],
    rentals: [
        {
            id: testId("rent"),
            name: "Unit rent",
            propertyId: testId("property"),
            propertyName: "Unit",
            amount: 500,
            currency: "AUD",
            frequency: "week",
            startDate: "2026-01-01",
            endDate: null,
            nextDue: "2026-10-01",
            linkedAccountId: testId("everyday"),
        },
    ],
    ...overrides,
});

describe("connected budget", () => {
    it("combines take-home pay, rent, debt service and annual bills without counting salary, bonuses or super twice", () => {
        const plan = composeBudgetPlan(inputs(), "2026-10-09");
        expect(plan.monthlyIncome).toBe(8666.67);
        expect(plan.monthlyExpenses).toBe(1183.33);
        expect(plan.monthlyAvailable).toBe(7483.34);
        expect(plan.entries).toHaveLength(4);
        expect(plan.annualIncome).toBe(104000);
        expect(plan.annualExpenses).toBe(14200);
        expect(
            plan.entries.find((e) => e.source === "budget")?.monthlyAmount,
        ).toBe(100);
    });
    it.each([
        ["w", 52000],
        ["2w", 26000],
        ["4w", 13000],
        ["m", 12000],
        ["2m", 6000],
        ["x2m", 24000],
    ] as const)("annualises %s pay correctly", (payFrequency, annual) => {
        const plan = composeBudgetPlan(
            inputs({
                employments: [{ ...job, payFrequency, netPay: 1000 }],
                rentals: [],
            }),
            "2026-10-09",
        );
        expect(plan.monthlyIncome).toBe(Math.round((annual / 12) * 100) / 100);
    });
    it("does not present missing amounts as disposable cash", () => {
        const plan = composeBudgetPlan(
            inputs({
                employments: [{ ...job, netPay: null }],
                liabilities: [{ ...loan, minimumPayment: 0 }],
            }),
            "2026-10-09",
        );
        expect(plan.incomplete).toBe(true);
        expect(plan.monthlyAvailable).toBeNull();
        expect(plan.entries.filter((e) => e.issue)).toHaveLength(2);
        expect(plan.monthlyIncome).toBe(2166.67);
    });
    it("allows explicitly zero net pay but flags unpaid or unknown employment status for review", () => {
        expect(
            composeBudgetPlan(
                inputs({ employments: [{ ...job, netPay: 0 }] }),
                "2026-10-09",
            ).incomplete,
        ).toBe(false);
        expect(
            composeBudgetPlan(
                inputs({ employments: [{ ...job, status: "long_leave" }] }),
                "2026-10-09",
            ).incomplete,
        ).toBe(true);
    });
    it("does not reinterpret an unsupported legacy repayment frequency as monthly", () => {
        const plan = composeBudgetPlan(
            inputs({
                liabilities: [{ ...loan, paymentFrequencyKnown: false }],
            }),
            "2026-10-09",
        );
        expect(plan.monthlyAvailable).toBeNull();
        expect(
            plan.entries.find((entry) => entry.source === "liability")?.amount,
        ).toBeNull();
    });
    it("uses current lifecycle dates, keeps upcoming sources and stops ended income", () => {
        const plan = composeBudgetPlan(
            inputs({
                employments: [
                    {
                        ...job,
                        startDate: "2026-11-01",
                        status: "waiting_start",
                    },
                    {
                        ...job,
                        id: testId("ended"),
                        status: "resigned",
                        endDate: "2026-09-30",
                    },
                ],
            }),
            "2026-10-09",
        );
        expect(plan.monthlyIncome).toBe(2166.67);
        expect(
            plan.entries
                .filter((e) => e.source === "employment")
                .every((e) => !e.active),
        ).toBe(true);
        expect(
            planOccurrences(plan.entries, "2026-10-01", "2026-10-31").some(
                (e) => e.entry.source === "employment",
            ),
        ).toBe(false);
    });
    it("counts each split once and excludes paid-off loans while retaining unknown bank balances", () => {
        const plan = composeBudgetPlan(
            inputs({
                liabilities: [
                    loan,
                    loan,
                    { ...loan, id: testId("fixed") },
                    { ...loan, id: testId("paid"), effectiveBalance: 0 },
                    {
                        ...loan,
                        id: testId("unknown"),
                        balanceSource: "bank",
                        effectiveBalance: null,
                    },
                ],
            }),
            "2026-10-09",
        );
        expect(
            plan.entries.filter((e) => e.source === "liability"),
        ).toHaveLength(3);
        expect(plan.monthlyExpenses).toBe(3350);
    });
    it("excludes foreign currencies transparently without treating them as AUD or blocking known AUD totals", () => {
        const plan = composeBudgetPlan(
            inputs({
                employments: [{ ...job, currency: "USD", netPay: null }],
            }),
            "2026-10-09",
        );
        expect(plan.excludedCurrencies).toEqual(["USD"]);
        expect(plan.incomplete).toBe(false);
        expect(plan.monthlyIncome).toBe(2166.67);
    });
    it("retains manual other income and reads totals beyond the first display page", () => {
        const plan = composeBudgetPlan(
            inputs({
                budgets: Array.from({ length: 601 }, (_, i) => ({
                    ...budget,
                    id: testId(String(i)),
                    frequency: "month",
                    amount: 1,
                    direction: "income",
                })),
            }),
            "2026-10-09",
        );
        expect(plan.monthlyIncome).toBe(9267.67);
    });
});

describe("connected calendar", () => {
    it("shows three fortnightly payments in October without changing monthly averages", () => {
        const plan = composeBudgetPlan(inputs(), "2026-10-09");
        const rows = planOccurrences(plan.entries, "2026-10-01", "2026-10-31");
        expect(
            rows
                .filter((r) => r.entry.source === "employment")
                .map((r) => r.date),
        ).toEqual(["2026-10-02", "2026-10-16", "2026-10-30"]);
        expect(rows.filter((r) => r.entry.source === "liability")).toHaveLength(
            3,
        );
        expect(rows.filter((r) => r.entry.source === "rental")).toHaveLength(5);
    });
    it("does not guess fortnightly phase from weekday or employment start", () => {
        const plan = composeBudgetPlan(
            inputs({
                employments: [{ ...job, nextPayDate: null, payDayOfWeek: 0 }],
                liabilities: [{ ...loan, nextPaymentDate: null }],
            }),
            "2026-10-09",
        );
        expect(plan.monthlyAvailable).not.toBeNull();
        expect(calendarCoverage(plan, "2026-10-01", "2026-10-31")).toHaveLength(
            2,
        );
        expect(
            planOccurrences(plan.entries, "2026-10-01", "2026-10-31").every(
                (r) => r.entry.source === "rental",
            ),
        ).toBe(true);
    });
    it("honours Monday=0 and weekly weekday configuration", () => {
        const plan = composeBudgetPlan(
            inputs({
                employments: [
                    {
                        ...job,
                        nextPayDate: null,
                        payFrequency: "w",
                        payDayOfWeek: 0,
                    },
                ],
            }),
            "2026-10-09",
        );
        expect(
            planOccurrences(plan.entries, "2026-10-01", "2026-10-31")
                .filter((r) => r.entry.source === "employment")
                .map((r) => r.date),
        ).toEqual(["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"]);
    });
    it("plans every two months as six payments a year with calendar month-end clamping", () => {
        const plan = composeBudgetPlan(
            inputs({
                budgets: [
                    {
                        ...budget,
                        amount: 120,
                        nextDue: "2026-08-31",
                        frequency: "two-months",
                    },
                ],
            }),
            "2026-08-01",
        );
        const entry = plan.entries.find((row) => row.source === "budget");
        expect(entry?.monthlyAmount).toBe(60);
        expect(
            planOccurrences(plan.entries, "2026-08-01", "2027-02-28")
                .filter((row) => row.entry.source === "budget")
                .map((row) => row.date),
        ).toEqual(["2026-08-31", "2026-10-31", "2026-12-31", "2027-02-28"]);
    });
    it("clamps month ends, restores the original day and includes leap days", () => {
        const plan = composeBudgetPlan(
            inputs({
                budgets: [
                    { ...budget, nextDue: "2028-01-31", frequency: "month" },
                ],
            }),
            "2028-01-01",
        );
        expect(
            planOccurrences(plan.entries, "2028-02-01", "2028-03-31")
                .filter((r) => r.entry.source === "budget")
                .map((r) => r.date),
        ).toEqual(["2028-02-29", "2028-03-31"]);
    });
    it("supports twice-monthly salaries without inventing a fortnightly cycle", () => {
        const plan = composeBudgetPlan(
            inputs({
                employments: [
                    {
                        ...job,
                        payFrequency: "x2m",
                        payDayOfMonth: 15,
                        secondPayDayOfMonth: 31,
                    },
                ],
            }),
            "2026-02-01",
        );
        expect(
            planOccurrences(plan.entries, "2026-02-01", "2026-02-28")
                .filter((r) => r.entry.source === "employment")
                .map((r) => r.date),
        ).toEqual(["2026-02-15", "2026-02-28"]);
    });
    it("stops rent at the inclusive end date and rejects unbounded calendar requests", () => {
        const data = inputs();
        const plan = composeBudgetPlan(
            {
                ...data,
                rentals: [{ ...data.rentals[0], endDate: "2026-10-15" }],
            },
            "2026-10-09",
        );
        expect(
            planOccurrences(plan.entries, "2026-10-01", "2026-10-31")
                .filter((r) => r.entry.source === "rental")
                .map((r) => r.date),
        ).toEqual(["2026-10-01", "2026-10-08", "2026-10-15"]);
        expect(() =>
            planOccurrences(plan.entries, "2026-01-01", "2036-01-01"),
        ).toThrow();
    });
    it("retains both twice-monthly payments when their dates clamp to the same February day", () => {
        const plan = composeBudgetPlan(
            inputs({
                employments: [
                    {
                        ...job,
                        payFrequency: "x2m",
                        payDayOfMonth: 30,
                        secondPayDayOfMonth: 31,
                    },
                ],
            }),
            "2026-02-01",
        );
        const payments = planOccurrences(
            plan.entries,
            "2026-02-01",
            "2026-02-28",
        ).filter((r) => r.entry.source === "employment");
        expect(payments.map((r) => r.date)).toEqual([
            "2026-02-28",
            "2026-02-28",
        ]);
        expect(new Set(payments.map((r) => r.id)).size).toBe(2);
    });
});
