import { parseBankLoanTerms } from "@repo/database/wealth/loan-terms";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { readLoan } from "../../app/components/wealth/forms/loan-values";
import { LoanDialog } from "../../app/components/wealth/liabilities/loan-dialog";
import type { BankAccount } from "../wealth/types";

const identity = vi.hoisted(() => ({ currency: "AUD" }));
vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: identity.currency,
        brandfetchClientId: "test-client",
        instanceName: "Stash",
    }),
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("@/lib/wealth/client", () => ({ useWealthCommand: () => vi.fn() }));
vi.mock("../../app/components/wealth/forms/entry-dialog", () => ({
    EntryDialog: ({
        children,
        onOpen,
    }: {
        children: ReactNode;
        onOpen: () => void;
    }) => (
        <form>
            <button type="button" onClick={onOpen}>
                Reopen
            </button>
            {children}
        </form>
    ),
}));

const card: BankAccount = {
    id: "card",
    name: "Travel card",
    type: "credit-card",
    currency: "AUD",
    number: null,
    balance: -761.02,
    institution: "Bankwest",
    institutionLogo: "https://bankwest.com.au/logo.png",
    freshness: "fresh",
    observedAt: null,
    loanTerms: parseBankLoanTerms({
        lending_rate: null,
        lending_rates: [
            { rate: "0.1799", rate_type: "PURCHASE" },
            { rate: "0.2199", rate_type: "CASH_ADVANCE" },
        ],
    }),
};
const mortgage: BankAccount = {
    ...card,
    id: "mortgage",
    name: "Home loan",
    type: "loan",
    balance: -180000,
    loanTerms: parseBankLoanTerms({
        lending_rate: "0.0629",
        lending_rates: [
            {
                rate: "0.0629",
                rate_type: "VARIABLE",
                loan_purpose: "OWNER_OCCUPIED",
            },
        ],
        loan_details: {
            original_loan_amount: "201660.98",
            original_start_date: "2021-05-24",
            loan_end_date: "2051-05-31",
            min_instalment_amount: "1183.48",
            repayment_frequency: "P1M",
            repayment_type: "PRINCIPAL_AND_INTEREST",
            next_instalment_date: "2026-10-31",
        },
    }),
};
let root: Root, container: HTMLDivElement;
beforeEach(() => {
    identity.currency = "AUD";
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

it.each(["AUD", "NZD", "USD"])(
    "pins a manual loan's %s creation currency until its next session",
    async (currency) => {
        identity.currency = currency;
        await act(async () => root.render(<LoanDialog accounts={[]} />));
        expect(formData().get("currency")).toBe(currency);
        identity.currency = currency === "AUD" ? "USD" : "AUD";
        await act(async () => root.render(<LoanDialog accounts={[]} />));
        expect(formData().get("currency")).toBe(currency);
        const reopen = container.querySelector<HTMLButtonElement>("button");
        if (!reopen) throw new Error("Missing test session trigger");
        await act(async () => reopen.click());
        expect(formData().get("currency")).toBe(identity.currency);
    },
);

it("uses the deliberately linked account's currency before the reporting default", async () => {
    identity.currency = "NZD";
    await act(async () =>
        root.render(
            <LoanDialog accounts={[{ ...mortgage, currency: "USD" }]} />,
        ),
    );
    expect(formData().get("currency")).toBe("NZD");
    await chooseAccount(mortgage.name);
    expect(formData().get("currency")).toBe("USD");
    expect(readLoan(formData(), "USD", mortgage.id).currency).toBe("USD");
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function formData() {
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing liability form");

    return new FormData(form);
}
async function chooseAccount(label: string) {
    const labelElement = [...container.querySelectorAll("label")].find(
        (element) => element.textContent === "Linked loan account",
    );
    const trigger = labelElement?.htmlFor
        ? document.getElementById(labelElement.htmlFor)
        : null;
    if (!trigger) throw new Error("Missing account selector");
    await act(async () => trigger.click());
    const option = [
        ...document.querySelectorAll<HTMLElement>("[role=option]"),
    ].find((item) => item.textContent === label);
    if (!option) throw new Error(`Missing account option: ${label}`);
    await act(async () => option.click());
}

it("fills available card details through the real account selector, leaving unknown amounts and dates empty", async () => {
    await act(async () => root.render(<LoanDialog accounts={[card]} />));
    await chooseAccount(card.name);
    const data = formData();
    expect(Object.fromEntries(data)).toMatchObject({
        loanName: "Travel card",
        loanType: "credit",
        balance: "761.02",
        interestRate: "17.99",
        linkedAccountId: "card",
        balanceSource: "bank",
        syncedFields: '["interestRate"]',
        creditMinimumPercentage: "3",
        creditMinimumFloor: "40",
    });
    for (const field of ["startBalance", "startDate", "nextPaymentDate"])
        expect(data.get(field)).toBe("");
    expect(() => readLoan(data, "AUD", card.id)).toThrow(
        "Enter a valid start balance.",
    );
    expect(data.has("payment")).toBe(false);
    data.set("creditMinimumPercentage", "");
    expect(() => readLoan(data, "AUD", card.id)).toThrow(
        "Enter a valid credit minimum percentage.",
    );
});

it("fills the complete lender schedule and clears it when switching to an account without those terms", async () => {
    await act(async () =>
        root.render(<LoanDialog accounts={[card, mortgage]} />),
    );
    await chooseAccount(mortgage.name);
    expect(readLoan(formData(), "AUD", mortgage.id)).toMatchObject({
        name: "Home loan",
        type: "mortgage",
        currency: "AUD",
        currentBalance: 180000,
        startBalance: 201660.98,
        interestRate: 6.29,
        minimumPayment: 1183.48,
        frequency: "month",
        startDate: "2021-05-24",
        endDate: "2051-05-31",
        repaymentType: "PRINCIPAL_AND_INTEREST",
        rateType: "VARIABLE",
        nextPaymentDate: "2026-10-31",
    });
    expect(JSON.parse(String(formData().get("syncedFields")))).toHaveLength(7);
    await chooseAccount(card.name);
    expect(formData().get("loanName")).toBe("Travel card");
    for (const field of [
        "startBalance",
        "startDate",
        "endDate",
        "nextPaymentDate",
        "rateType",
        "repaymentType",
    ])
        expect(formData().get(field)).toBe("");
    expect(formData().has("payment")).toBe(false);
    expect(formData().get("creditMinimumPercentage")).toBe("3");
    expect(formData().get("creditMinimumFloor")).toBe("40");
});

it("fills cached details arriving after selection without replacing a manually entered rate", async () => {
    await act(async () =>
        root.render(
            <LoanDialog accounts={[{ ...mortgage, loanTerms: null }]} />,
        ),
    );
    await chooseAccount(mortgage.name);
    const input = container.querySelector<HTMLInputElement>(
        'input[name="interestRate"]',
    );
    if (!input) throw new Error("Missing interest rate");
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input, "5.5");
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => root.render(<LoanDialog accounts={[mortgage]} />));
    expect(formData().get("interestRate")).toBe("5.5");
    expect(formData().get("payment")).toBe("1183.48");
    expect(formData().get("loanType")).toBe("mortgage");
    expect(formData().get("nextPaymentDate")).toBe("2026-10-31");
});
