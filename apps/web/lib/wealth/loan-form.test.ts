import { expect, it } from "vitest";
import {
    createLoanForm,
    linkLoanForm,
    loanFormValues,
    toggleLoanSync,
    updateLoanField,
} from "./loan-form";
import type { BankLoanTerms } from "./types";

const terms: BankLoanTerms = {
    interestRate: 6.25,
    startDate: "2020-04-01",
    minimumPayment: 200,
    frequency: "fortnight",
    repaymentType: "PRINCIPAL_AND_INTEREST",
    observedAt: "2026-10-13T00:00:00Z",
};
it("auto-fills and locks available lender fields when a new loan is linked", () => {
    const state = linkLoanForm(createLoanForm(), "account", terms);
    expect(state.syncedFields).toContain("interestRate");
    expect(loanFormValues(state)).toMatchObject({
        interestRate: "6.25",
        startDate: "2020-04-01",
        minimumPayment: "200",
        frequency: "fortnight",
    });
});
it("unlocking retains the effective value and prevents later provider updates", () => {
    const linked = linkLoanForm(createLoanForm(), "account", terms);
    const unlocked = updateLoanField(
        toggleLoanSync(linked, "interestRate"),
        "interestRate",
        "5.75",
    );
    const refreshed = linkLoanForm(unlocked, "account", {
        ...terms,
        interestRate: 7,
    });
    expect(loanFormValues(refreshed).interestRate).toBe("5.75");
    expect(refreshed.syncedFields).not.toContain("interestRate");
    expect(
        loanFormValues(toggleLoanSync(refreshed, "interestRate")).interestRate,
    ).toBe("7");
});
it("unlinks without losing the last synced values", () => {
    const state = linkLoanForm(
        linkLoanForm(createLoanForm(), "account", terms),
        null,
        null,
    );
    expect(state.syncedFields).toEqual([]);
    expect(loanFormValues(state).interestRate).toBe("6.25");
});
it("keeps manually overridden fields when changing the linked account", () => {
    const linked = linkLoanForm(createLoanForm(), "account", terms);
    const unlocked = toggleLoanSync(linked, "interestRate");
    const next = linkLoanForm(unlocked, "another", {
        ...terms,
        interestRate: 8,
    });
    expect(loanFormValues(next).interestRate).toBe("6.25");
    expect(next.syncedFields).not.toContain("interestRate");
});
it("minimum repayment and frequency unlock together", () => {
    const state = toggleLoanSync(
        linkLoanForm(createLoanForm(), "account", terms),
        "minimumPayment",
    );
    expect(loanFormValues(state)).toMatchObject({
        minimumPayment: "200",
        frequency: "fortnight",
    });
    expect(state.syncedFields).not.toContain("minimumPayment");
});
it("preserves stored manual overrides when the previous account's terms are unavailable", () => {
    const state = createLoanForm({
        id: "loan",
        name: "Loan",
        currency: "AUD",
        type: "personal",
        startBalance: 12000,
        currentBalance: 6000,
        effectiveBalance: 6000,
        interestRate: 5,
        minimumPayment: 200,
        frequency: "month",
        linkedAccountId: "old",
        balanceSource: "manual",
        bankObservedAt: null,
        bankFreshness: null,
        bankLoanTerms: null,
        syncedFields: [],
    });
    const relinked = linkLoanForm(state, "replacement", terms);
    expect(loanFormValues(relinked).interestRate).toBe("5");
    expect(relinked.syncedFields).not.toContain("interestRate");
});
