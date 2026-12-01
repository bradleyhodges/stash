import assert from "node:assert/strict";
import { test } from "node:test";
import type { Liability } from "@repo/shared/wealth/types";
import { loanPayoffDetails, projectLoanPayoff } from "../budget/loan-payoff";
import {
    availableLoanFields,
    parseBankLoanTerms,
    resolveLoanTerms,
} from "../wealth/loan-terms";

test("loan payoff dates require a real calendar day", () => {
    const inputs = { balance: 200, annualRate: 0, monthlyPayment: 100 };
    assert.equal(
        projectLoanPayoff({ ...inputs, asOf: "2028-02-29" }).points[0]?.date,
        "2028-02-29",
    );
    assert.throws(
        () => projectLoanPayoff({ ...inputs, asOf: "2026-02-29" }),
        /inputs are incomplete or invalid/,
    );
});

const payload = {
    lending_rate: "0.0629",
    lending_rates: [
        {
            rate: "0.0629",
            rate_type: "VARIABLE",
            loan_purpose: "OWNER_OCCUPIED",
        },
    ],
    loan_details: {
        original_start_date: "2021-05-31",
        loan_end_date: "2051-05-31",
        original_loan_amount: "201660.98",
        min_instalment_amount: "1183.48",
        repayment_frequency: "P1M",
        repayment_type: "PRINCIPAL_AND_INTEREST",
        next_instalment_date: "2026-10-31",
    },
};
test("provider loan fields validate independently and retain major amounts and percent rates", () => {
    const terms = parseBankLoanTerms(payload, "2026-10-01T09:00:00Z");
    assert.equal(terms?.interestRate, 6.29);
    assert.equal(terms?.startBalance, 201660.98);
    assert.equal(terms?.startDate, "2021-05-31");
    assert.equal(terms?.minimumPayment, 1183.48);
    assert.equal(terms?.frequency, "month");
    assert.equal(terms?.loanPurpose, "OWNER_OCCUPIED");
    assert.equal(terms?.nextPaymentDate, "2026-10-31");
    assert.equal(availableLoanFields(terms).length, 7);
    const bad = parseBankLoanTerms({
        lending_rate: "Infinity",
        loan_details: {
            ...payload.loan_details,
            original_start_date: "2021-02-31",
            repayment_frequency: "garbage",
            original_loan_amount: -1,
        },
    });
    assert.equal(bad?.interestRate, undefined);
    assert.equal(bad?.startDate, undefined);
    assert.equal(bad?.startBalance, undefined);
    assert.equal(bad?.minimumPayment, undefined);
    assert.equal(bad?.frequency, undefined);
    assert.equal(bad?.endDate, "2051-05-31");
});

test("uses an unambiguous purchase rate without confusing interest cadence with repayments", () => {
    const terms = parseBankLoanTerms({
        lending_rate: null,
        loan_details: null,
        lending_rates: [
            {
                rate: "0.1799",
                rate_type: "PURCHASE",
                application_frequency: "P1M",
            },
            { rate: "0.1799", rate_type: "PURCHASE" },
            { rate: "0.2199", rate_type: "CASH_ADVANCE" },
        ],
    });
    assert.deepEqual(terms, { interestRate: 17.99, observedAt: null });
});

test("does not choose between conflicting, tiered or promotional fallback rates", () => {
    for (const lending_rates of [
        [
            { rate: "0.1799", rate_type: "PURCHASE" },
            { rate: "0", rate_type: "PURCHASE" },
        ],
        [
            {
                rate: "0.1799",
                rate_type: "PURCHASE",
                tiers: [{ minimum_value: 1000 }],
            },
        ],
        [
            { rate: "0.1799", rate_type: "PURCHASE" },
            { rate: "invalid", rate_type: "PURCHASE" },
        ],
        [{ rate: "0.2199", rate_type: "CASH_ADVANCE" }],
        [{ rate: "0", rate_type: "INTRODUCTORY" }],
    ])
        assert.equal(parseBankLoanTerms({ lending_rates }), null);
});

test("prefers the account's explicit rate and only derives an unambiguous rate type", () => {
    assert.equal(
        parseBankLoanTerms({
            ...payload,
            lending_rates: [{ rate: "0.05", rate_type: "VARIABLE" }],
        })?.interestRate,
        6.29,
    );
    assert.equal(
        parseBankLoanTerms({
            lending_rates: [{ rate: "0.05", rate_type: "VARIABLE" }],
        })?.interestRate,
        5,
    );
    assert.equal(
        parseBankLoanTerms({
            lending_rate: "0.05",
            lending_rates: [
                { rate: "0.05", rate_type: "VARIABLE" },
                { rate: "0.05", rate_type: "FIXED" },
            ],
        })?.rateType,
        undefined,
    );
});

test("keeps a valid next repayment date even when no syncable terms are supplied", () => {
    assert.deepEqual(
        parseBankLoanTerms({
            loan_details: { next_instalment_date: "2026-10-31" },
        }),
        { nextPaymentDate: "2026-10-31", observedAt: null },
    );
    assert.equal(
        parseBankLoanTerms({
            loan_details: { next_instalment_date: "2026-02-30" },
        }),
        null,
    );
});

test("does not infer a single loan purpose from mixed or missing provider purposes", () => {
    for (const purpose of ["INVESTMENT", undefined, "unknown"]) {
        assert.equal(
            parseBankLoanTerms({
                lending_rates: [
                    {
                        rate: "0.05",
                        rate_type: "VARIABLE",
                        loan_purpose: "OWNER_OCCUPIED",
                    },
                    {
                        rate: "0.05",
                        rate_type: "VARIABLE",
                        loan_purpose: purpose,
                    },
                ],
            })?.loanPurpose,
            undefined,
        );
    }
});
test("explicit field locks are authoritative and missing bank data never overwrites a manual value", () => {
    const base = {
        interestRate: 7,
        startBalance: 99,
        minimumPayment: 50,
        frequency: "week" as const,
    };
    assert.deepEqual(
        resolveLoanTerms(base, [], parseBankLoanTerms(payload)),
        base,
    );
    assert.deepEqual(
        resolveLoanTerms(
            base,
            ["interestRate", "minimumPayment"],
            parseBankLoanTerms(payload),
        ),
        {
            ...base,
            interestRate: 6.29,
            minimumPayment: 1183.48,
            frequency: "month",
        },
    );
    assert.deepEqual(
        resolveLoanTerms(
            base,
            ["interestRate"],
            parseBankLoanTerms({ lending_rate: "broken" }),
        ),
        base,
    );
});
test("budget payoff respects unlocked manual terms", () => {
    const loan: Liability = {
        id: "loan",
        name: "Loan",
        type: "mortgage",
        currency: "AUD",
        startBalance: 100000,
        currentBalance: 90000,
        effectiveBalance: 90000,
        interestRate: 5,
        minimumPayment: 800,
        frequency: "month",
        linkedAccountId: "bank",
        balanceSource: "bank",
        bankObservedAt: null,
        bankFreshness: null,
        syncedFields: [],
        repaymentType: "INTEREST_ONLY",
        rateType: "FIXED",
        endDate: "2030-01-01",
    };
    const payoff = loanPayoffDetails(loan, payload);
    assert.equal(payoff.annualRate, 0.05);
    assert.equal(payoff.minimumMonthlyPayment, 800);
    assert.equal(payoff.rateType, "FIXED");
    assert.equal(payoff.repaymentType, "INTEREST_ONLY");
    assert.equal(payoff.originalAmount, 100000);
    assert.equal(payoff.loanEndDate, "2030-01-01");
});
test("unrepresentable money and inconsistent synced dates stay unavailable", () => {
    assert.equal(
        parseBankLoanTerms({
            loan_details: {
                original_loan_amount: "1.234",
                min_instalment_amount: "1.234",
                repayment_frequency: "P1M",
            },
        }),
        null,
    );
    const saved = { startDate: "2025-01-01", endDate: "2030-01-01" };
    assert.deepEqual(
        resolveLoanTerms(saved, ["endDate"], {
            endDate: "2020-01-01",
            observedAt: null,
        }),
        saved,
    );
});
test("budget keeps a saved synced repayment when a later bank response has an invalid cadence", () => {
    const loan: Liability = {
        id: "loan",
        name: "Loan",
        type: "mortgage",
        currency: "AUD",
        startBalance: 100000,
        currentBalance: 90000,
        effectiveBalance: 90000,
        interestRate: 5,
        minimumPayment: 800,
        frequency: "month",
        linkedAccountId: "bank",
        balanceSource: "bank",
        bankObservedAt: null,
        bankFreshness: null,
        syncedFields: ["minimumPayment", "rateType"],
        rateType: "FIXED",
    };
    const payoff = loanPayoffDetails(loan, {
        lending_rates: [{ rate_type: "garbage" }],
        loan_details: {
            min_instalment_amount: "100",
            repayment_frequency: "garbage",
        },
    });
    assert.equal(payoff.minimumMonthlyPayment, 800);
    assert.equal(payoff.rateType, "FIXED");
});
