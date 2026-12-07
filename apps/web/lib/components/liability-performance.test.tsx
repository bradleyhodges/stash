import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LoanFields } from "../../app/components/wealth/forms/loan-fields";
import { readLoan } from "../../app/components/wealth/forms/loan-values";
import { LiabilityMetrics } from "../../app/components/wealth/liabilities/liabilities-metrics";
import { money } from "../wealth/format";
import { buildLiabilityPerformance } from "../wealth/liability-performance";
import type { BankLoanTerms } from "../wealth/types";

const identity = vi.hoisted(() => ({ currency: "AUD" }));
vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => identity,
}));

vi.mock("@repo/design-system/fonts", () => ({
    font: {
        inter: { className: "font-inter" },
        figtree: { className: "font-figtree" },
    },
}));
vi.mock("@/lib/wealth/use-liability-performance", () => ({
    useLiabilityPerformance: () => query,
}));
vi.mock(
    "../../app/components/wealth/liabilities/liabilities-metrics-plots",
    () => ({
        LoanPaydownPlot: () => <div data-testid="loan-paydown-plot" />,
        LoanBreakdownPlot: () => <div data-testid="loan-breakdown-plot" />,
    }),
);

const performance = buildLiabilityPerformance({
    asOf: "2026-10-13",
    loans: [
        {
            id: "loan",
            name: "Home loan",
            currency: "AUD",
            type: "mortgage",
            startBalance: 12000,
            currentBalance: 6000,
            effectiveBalance: 6000,
            interestRate: 0,
            configuredInterestRate: 0,
            paymentFrequencyKnown: true,
            minimumPayment: 500,
            frequency: "month",
            linkedAccountId: null,
            balanceSource: "manual",
            bankObservedAt: null,
            bankFreshness: null,
            startDate: "2025-10-13",
        },
    ],
    observations: [],
    payments: [],
    monthlyExtras: {},
});
const query = {
    data: performance as typeof performance | undefined,
    error: null as Error | null,
    refetch: vi.fn(),
};
const terms: BankLoanTerms = {
    interestRate: 6.25,
    startBalance: 12000,
    startDate: "2025-10-13",
    minimumPayment: 500,
    frequency: "month",
    repaymentType: "PRINCIPAL_AND_INTEREST",
    rateType: "VARIABLE",
    endDate: "2028-10-13",
    observedAt: null,
};
const accountControls = {
    accounts: [],
    reset: vi.fn(),
    accountId: "account",
    setAccountId: vi.fn(),
    setBalanceSource: vi.fn(),
    selectedAccount: null,
};
let root: Root, container: HTMLDivElement;
beforeEach(() => {
    identity.currency = "AUD";
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    query.data = performance;
    query.error = null;
    vi.clearAllMocks();
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function element<T extends Element>(selector: string): T {
    const result = container.querySelector<T>(selector);
    if (!result) throw new Error(`Expected element: ${selector}`);

    return result;
}
const button = (label: string) =>
    element<HTMLButtonElement>(`button[aria-label="${label}"]`);

it("submits all locked loan terms and requires the establishment date", async () => {
    await act(async () =>
        root.render(
            <form>
                <LoanFields
                    {...accountControls}
                    linkedAccountId="account"
                    bankTerms={terms}
                    bankBalance={-6000}
                />
            </form>,
        ),
    );
    const form = element<HTMLFormElement>("form");
    const data = new FormData(form);
    expect(data.getAll("interestRate")).toEqual(["6.25"]);
    expect(data.getAll("payment")).toEqual(["500"]);
    expect(data.getAll("frequency")).toEqual(["month"]);
    expect(data.get("startDate")).toBe("2025-10-13");
    expect(JSON.parse(String(data.get("syncedFields")))).toHaveLength(7);
    expect(readLoan(data, "AUD", "account")).toMatchObject({
        interestRate: 6.25,
        startDate: "2025-10-13",
        minimumPayment: 500,
        currentBalance: 6000,
    });
    await act(async () => button("Unlock loan start date").click());
    expect(
        container.querySelector<HTMLInputElement>(
            'input[required][placeholder="DD/MM/YYYY"]',
        ) ?? container.querySelector("input[required]"),
    ).toBeTruthy();
});
it("keeps cached loan forecasts visible when their independent refresh fails", async () => {
    query.error = new Error("Forecast refresh failed");
    await act(async () => root.render(<LiabilityMetrics />));
    expect(
        container.querySelector('[aria-label="Loan performance"]'),
    ).not.toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "Showing your last loaded information",
    );
    expect(container.querySelectorAll('[role="alert"]')).toHaveLength(1);
    const retry = [
        ...container.querySelectorAll<HTMLButtonElement>("button"),
    ].find((item) => item.textContent?.trim() === "Retry update");
    if (!retry) throw new Error("Missing forecast retry");
    await act(async () => retry.click());
    expect(query.refetch).toHaveBeenCalledOnce();
});
it("displays the bank balance without rewriting the stored manual balance", async () => {
    const loan = {
        ...performance.loans[0],
        ...{
            startBalance: 12000,
            type: "mortgage" as const,
            balanceSource: "bank" as const,
            frequency: "month" as const,
            effectiveBalance: 5000,
            currentBalance: 6000,
            interestRate: 0,
            minimumPayment: 500,
            linkedAccountId: "account",
            bankObservedAt: null,
            bankFreshness: null,
        },
    };
    await act(async () =>
        root.render(
            <form>
                <LoanFields
                    {...accountControls}
                    loan={loan}
                    bankBalance={-5000}
                    bankTracking
                />
            </form>,
        ),
    );
    const field = element<HTMLInputElement>('input[name="bankBalance"]');
    expect(Number(field.value.replaceAll(",", ""))).toBe(5000);
    expect(field.readOnly).toBe(true);
    expect(
        new FormData(element<HTMLFormElement>("form")).getAll("balance"),
    ).toEqual(["6000"]);
});
it("unlocks the current value, allows manual edits and resumes sync on relink", async () => {
    await act(async () =>
        root.render(
            <form>
                <LoanFields
                    {...accountControls}
                    linkedAccountId="account"
                    bankTerms={terms}
                />
            </form>,
        ),
    );
    expect(button("Unlock interest rate").getAttribute("aria-pressed")).toBe(
        "true",
    );
    await act(async () => button("Unlock interest rate").click());
    const input = element<HTMLInputElement>('input[name="interestRate"]');
    expect(input.matches(":disabled")).toBe(false);
    expect(input.value).toBe("6.25");
    const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
    )?.set;
    if (!setter) throw new Error("Expected native input setter");
    await act(async () => {
        setter.call(input, "5.5");
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(
        new FormData(element<HTMLFormElement>("form")).get("interestRate"),
    ).toBe("5.5");
    await act(async () => button("Sync interest rate").click());
    expect(
        new FormData(element<HTMLFormElement>("form")).get("interestRate"),
    ).toBe("6.25");
});
it("keeps an explicitly unavailable bank balance empty instead of using the previous balance", async () => {
    await act(async () =>
        root.render(
            <form>
                <LoanFields
                    {...accountControls}
                    loan={{
                        id: "loan",
                        name: "Home loan",
                        currency: "AUD",
                        type: "mortgage",
                        startBalance: 12000,
                        effectiveBalance: 5000,
                        currentBalance: 6000,
                        interestRate: 0,
                        minimumPayment: 500,
                        frequency: "month",
                        balanceSource: "bank",
                        linkedAccountId: "account",
                        bankObservedAt: null,
                        bankFreshness: null,
                    }}
                    bankBalance={null}
                    bankTracking
                />
            </form>,
        ),
    );
    expect(element<HTMLInputElement>('input[name="bankBalance"]').value).toBe(
        "",
    );
    expect(new FormData(element<HTMLFormElement>("form")).get("balance")).toBe(
        "6000",
    );
});
it("does not lose manual text while changing the linked account", async () => {
    await act(async () =>
        root.render(
            <form>
                <LoanFields
                    {...accountControls}
                    linkedAccountId="account"
                    bankTerms={terms}
                />
            </form>,
        ),
    );
    const input = element<HTMLInputElement>('input[name="loanName"]');
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input, "My home loan");
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
        root.render(
            <form>
                <LoanFields
                    {...accountControls}
                    linkedAccountId="another"
                    bankTerms={{ ...terms, interestRate: 7 }}
                />
            </form>,
        ),
    );
    expect(new FormData(element<HTMLFormElement>("form")).get("loanName")).toBe(
        "My home loan",
    );
    expect(
        new FormData(element<HTMLFormElement>("form")).get("interestRate"),
    ).toBe("7");
});
it("renders real principal progress and accessible estimate details", async () => {
    await act(async () => root.render(<LiabilityMetrics />));
    expect(container.textContent).toContain("50%");
    expect(container.textContent).toContain("$6,000");
    expect(container.textContent).toContain("13 Oct 2027");
    expect(container.textContent).toContain("Estimated lifetime payments");
    expect(container.textContent).not.toContain("10.7%");
});

it.each(["NZD", "USD"])(
    "defaults liability charts to %s when matching loans exist",
    async (currency) => {
        identity.currency = currency;
        query.data = {
            ...performance,
            currencies: ["AUD", currency],
            loans: [
                ...performance.loans,
                {
                    ...performance.loans[0],
                    id: "selected",
                    name: "Selected loan",
                    currency,
                    originalBalance: 10000,
                    currentBalance: 4000,
                },
            ],
        };
        await act(async () => root.render(<LiabilityMetrics />));
        expect(container.textContent).toContain(money(4000, currency, true));
        expect(container.textContent).toContain("Selected loan");
        expect(container.textContent).not.toContain("Home loan");
        identity.currency = "AUD";
        await act(async () => root.render(<LiabilityMetrics />));
        expect(container.textContent).toContain("Home loan");
        expect(container.textContent).not.toContain("Selected loan");
    },
);
it("provides distinct empty, loading and retry states", async () => {
    query.data = undefined;
    await act(async () => root.render(<LiabilityMetrics />));
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
        "Loading loan history",
    );
    query.error = new Error("Loan history could not be loaded.");
    await act(async () => root.render(<LiabilityMetrics />));
    expect(container.querySelector('[role="alert"]')).toBeTruthy();
    await act(async () => element<HTMLButtonElement>("button").click());
    expect(query.refetch).toHaveBeenCalledOnce();
    query.data = { ...performance, loans: [] };
    query.error = null;
    await act(async () => root.render(<LiabilityMetrics />));
    expect(container.textContent).toContain("Add your first liability");
});

it("shows the chart frames and both plots when the first loan arrives", async () => {
    query.data = { ...performance, loans: [], currencies: [] };
    await act(async () => root.render(<LiabilityMetrics />));
    expect(container.textContent).not.toContain("Loan repayment progress");

    query.data = performance;
    await act(async () => root.render(<LiabilityMetrics />));
    expect(container.textContent).toContain("Loan repayment progress");
    expect(container.textContent).toContain("Loan balances and lifetime cost");
    await vi.waitFor(() => {
        expect(
            container.querySelector('[data-testid="loan-paydown-plot"]'),
        ).not.toBeNull();
        expect(
            container.querySelector('[data-testid="loan-breakdown-plot"]'),
        ).not.toBeNull();
    });
});
it("includes increased balances when calculating portfolio progress", async () => {
    query.data = {
        ...performance,
        loans: [
            ...performance.loans,
            {
                ...performance.loans[0],
                id: "increased",
                name: "Increased balance",
                originalBalance: 5000,
                currentBalance: 7000,
                principalRepaid: 0,
            },
        ],
    };
    await act(async () => root.render(<LiabilityMetrics />));
    expect(container.textContent).toContain("23.5%");
    expect(container.textContent).toContain("$4,000");
});

it("makes forecasts in every recorded currency reachable without combining them", async () => {
    query.data = {
        ...performance,
        currencies: ["AUD", "USD"],
        loans: [
            ...performance.loans,
            {
                ...performance.loans[0],
                id: "foreign",
                name: "Foreign loan",
                currency: "USD",
                originalBalance: 10000,
                currentBalance: 4000,
            },
        ],
    };
    await act(async () => root.render(<LiabilityMetrics />));
    expect(container.textContent).toContain("$6,000");
    expect(container.textContent).not.toContain("Foreign loan");
    const label = [...container.querySelectorAll("label")].find(
        (item) => item.textContent === "Chart currency",
    );
    const trigger = label?.htmlFor
        ? document.getElementById(label.htmlFor)
        : null;
    if (!trigger) throw new Error("Missing chart currency selector");
    await act(async () => trigger.click());
    const option = [
        ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((item) => item.textContent === "USD");
    if (!option) throw new Error("Missing USD forecasts");
    await act(async () => option.click());
    expect(container.textContent).toContain("Foreign loan");
    expect(container.textContent).toMatch(/(?:US\$|USD\s*)4,000/);
    expect(container.textContent).not.toContain("Home loan");
});
