import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LoanFields } from "../../app/components/wealth/forms/loan-fields";
import { readLoan } from "../../app/components/wealth/forms/loan-values";
import type { Liability } from "../wealth/types";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
const controls = {
    accounts: [],
    reset: vi.fn(),
    accountId: "",
    setAccountId: vi.fn(),
    setBalanceSource: vi.fn(),
    selectedAccount: null,
};
const loan: Liability = {
    id: "card",
    name: "Card",
    type: "credit",
    currency: "AUD",
    startBalance: 10000,
    currentBalance: 1000,
    effectiveBalance: 1000,
    interestRate: 20,
    minimumPayment: 90,
    frequency: "week",
    linkedAccountId: null,
    balanceSource: "manual",
    bankObservedAt: null,
    bankFreshness: null,
};
let root: Root, container: HTMLDivElement;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
const form = (): HTMLFormElement => {
    const element = container.querySelector("form");
    if (!element) throw new Error("Expected a rendered credit card form");

    return element;
};

it("shows the percentage and optional floor in the former repayment slot without a cadence selector", async () => {
    await act(async () =>
        root.render(
            <form>
                <LoanFields {...controls} loan={loan} />
            </form>,
        ),
    );
    const percentage = container.querySelector<HTMLInputElement>(
        '[name="creditMinimumPercentage"]',
    );
    const floor = container.querySelector<HTMLInputElement>(
        '[name="creditMinimumFloor"]',
    );
    expect(percentage?.value).toBe("3");
    expect(percentage?.required).toBe(true);
    expect(floor?.value).toBe("40");
    expect(floor?.required).toBe(false);
    expect(container.querySelector('[name="payment"]')).toBeNull();
    expect(
        container.querySelectorAll('input[name="frequency"][type="hidden"]'),
    ).toHaveLength(1);
    expect(new FormData(form()).get("frequency")).toBe("month");
    expect(readLoan(new FormData(form()), "AUD")).toMatchObject({
        minimumPayment: 40,
        creditMinimumPercentage: 3,
        creditMinimumFloor: 40,
    });
});

it("restores saved card settings and allows the floor to be cleared", async () => {
    await act(async () =>
        root.render(
            <form>
                <LoanFields
                    {...controls}
                    loan={{
                        ...loan,
                        creditMinimumPercentage: 4.5,
                        creditMinimumFloor: 75,
                    }}
                />
            </form>,
        ),
    );
    const floor = container.querySelector<HTMLInputElement>(
        '[name="creditMinimumFloor"]',
    );
    expect(floor?.value).toBe("75");
    if (!floor) throw new Error("Missing floor field");
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(floor, "");
        floor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(readLoan(new FormData(form()), "AUD")).toMatchObject({
        minimumPayment: 45,
        creditMinimumPercentage: 4.5,
        creditMinimumFloor: null,
    });
});

it("keeps the dollar payment and cadence for other debt types", async () => {
    await act(async () =>
        root.render(
            <form>
                <LoanFields
                    {...controls}
                    loan={{ ...loan, type: "personal" }}
                />
            </form>,
        ),
    );
    expect(
        container.querySelector('[name="creditMinimumPercentage"]'),
    ).toBeNull();
    expect(new FormData(form()).get("payment")).toBe("90");
    expect(new FormData(form()).get("frequency")).toBe("week");
});
