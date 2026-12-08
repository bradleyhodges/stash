import type { LoanPayoffDetails } from "@repo/database/budget/loan-payoff";
import { act, type ComponentProps, useState } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, expect, it, vi } from "vitest";

import { BudgetPayoffTab } from "../../app/components/wealth/budget/items/item-dialog/payoff-calculator";

vi.mock("@repo/design-system/components/evilcharts/charts/area-chart", () => ({
    Area: () => null,
    EvilAreaChart: () => null,
    Grid: () => null,
    XAxis: () => null,
    YAxis: () => null,
}));
vi.mock("@repo/design-system/components/evilcharts/ui/tooltip", () => ({
    ChartTooltip: () => null,
    ChartTooltipContent: () => null,
}));
vi.mock("@repo/design-system/components/button", () => ({
    Button: ({ children, onClick }: ComponentProps<"button">) => (
        <button type="button" onClick={onClick}>
            {children}
        </button>
    ),
}));
vi.mock("@repo/design-system/components/slider", () => ({
    Slider: ({
        onValueChange,
        value,
    }: {
        onValueChange: (value: number) => void;
        value: number;
    }) => (
        <button
            type="button"
            data-value={value}
            onClick={() => onValueChange(250)}
        >
            Slide to 250
        </button>
    ),
}));
vi.mock("../../app/components/wealth/forms/number-field", () => ({
    MoneyField: ({ value, onInput }: ComponentProps<"input">) => (
        <input value={value} onInput={onInput} readOnly />
    ),
}));
const loan: LoanPayoffDetails = {
    balance: 9000,
    annualRate: 0.06,
    rateSource: "liability",
    rateType: null,
    repaymentType: null,
    kind: "mortgage",
    minimumMonthlyPayment: 500,
    minimumSource: "liability",
    scheduledMonthlyPayment: 500,
    scheduledAmount: 500,
    originalAmount: 10000,
    loanEndDate: null,
    offsetEnabled: false,
    observedAt: null,
    balanceObservedAt: null,
    lender: null,
};

/** Keep the payoff tab controlled while the input and slider update the same amount. */
const PayoffHarness = () => {
    const [extra, setExtra] = useState(50);

    return (
        <BudgetPayoffTab
            loan={loan}
            asOf="2026-10-18"
            currency="AUD"
            savedExtra={0}
            extra={extra}
            onChange={setExtra}
        />
    );
};

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
it("retains typed decimal text and immediately follows external payoff changes", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    try {
        await act(async () => root.render(<PayoffHarness />));
        const input = container.querySelector("input");
        if (!input) throw new Error("Missing extra payment input");
        await act(async () => {
            input.value = "50.00";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(input.value).toBe("50.00");
        const slider = [...container.querySelectorAll("button")].find(
            (button) => button.textContent === "Slide to 250",
        );
        if (!slider) throw new Error("Missing slider");
        await act(async () => {
            input.value = "-25";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(slider.dataset.value).toBe("50");
        await act(async () => slider.click());
        expect(input.value).toBe("250");
        expect(slider.dataset.value).toBe("250");
    } finally {
        await act(async () => root.unmount());
    }
});
