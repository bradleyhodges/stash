import { creditCardMinimum } from "@repo/database/wealth/credit-card-minimum";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import { describe, expect, it } from "vitest";

import { readLoan } from "../../app/components/wealth/forms/loan-values";
import {
    createLoanForm,
    linkLoanForm,
    loanFormValues,
    updateLoanField,
} from "./loan-form";

describe("credit card minimum repayments", () => {
    it.each([
        [10000, 3, 40, 300],
        [1000, 3, 40, 40],
        [20, 3, 40, 20],
        [0, 3, 40, 0],
        [1000, 3, null, 30],
        [123.45, 2.5, null, 3.09],
        [40.2, 2.5, null, 1.01],
    ])(
        "calculates the monthly minimum for %s owing",
        (balance, percentage, floor, expected) => {
            expect(creditCardMinimum(balance, percentage, floor)).toBe(
                expected,
            );
        },
    );

    it("defaults to 3 percent and 40 dollars and preserves edits while switching debt types", () => {
        let state = createLoanForm(undefined, { loanType: "credit" });
        expect(loanFormValues(state)).toMatchObject({
            creditMinimumPercentage: "3",
            creditMinimumFloor: "40",
            frequency: "month",
        });
        state = updateLoanField(state, "creditMinimumPercentage", "4.5");
        state = updateLoanField(state, "creditMinimumFloor", "");
        state = updateLoanField(state, "loanType", "personal");
        state = updateLoanField(state, "frequency", "week");
        state = updateLoanField(state, "loanType", "credit");
        expect(loanFormValues(state)).toMatchObject({
            creditMinimumPercentage: "4.5",
            creditMinimumFloor: "",
            frequency: "month",
        });
        expect(
            loanFormValues(updateLoanField(state, "loanType", "personal"))
                .frequency,
        ).toBe("week");
    });

    it("does not replace a card's monthly rule with a lender's fixed repayment", () => {
        const state = linkLoanForm(
            createLoanForm(),
            "bank",
            { minimumPayment: 999, frequency: "week", observedAt: null },
            { loanType: "credit" },
        );
        expect(loanFormValues(state).frequency).toBe("month");
    });

    it("submits a blank floor as null and forces monthly payments", () => {
        const form = new FormData();
        for (const [key, value] of Object.entries({
            loanName: "Card",
            loanType: "credit",
            startBalance: "10000",
            balance: "1000",
            interestRate: "20",
            creditMinimumPercentage: "3",
            creditMinimumFloor: "",
            frequency: "week",
            syncedFields: '["minimumPayment","interestRate"]',
        }))
            form.set(key, value);
        const card = readLoan(form, "AUD");
        expect(card).toMatchObject({
            creditMinimumPercentage: 3,
            creditMinimumFloor: null,
            minimumPayment: 30,
            frequency: "month",
            syncedFields: ["interestRate"],
        });
        const command = {
            action: "liability.create",
            requestId: "9463138b-a6d5-4dcd-9561-015dc83a3e72",
            liability: card,
        };
        expect(wealthCommandSchema.safeParse(command).success).toBe(true);
        for (const value of [0, -1, 101])
            expect(
                wealthCommandSchema.safeParse({
                    ...command,
                    liability: { ...card, creditMinimumPercentage: value },
                }).success,
            ).toBe(false);
        expect(
            wealthCommandSchema.safeParse({
                ...command,
                liability: { ...card, creditMinimumFloor: -1 },
            }).success,
        ).toBe(false);
    });
});
