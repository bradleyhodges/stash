import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import { PlanningPage } from "../../app/components/wealth/planning";
import { FireSection } from "../../app/components/wealth/planning/fire";
import { LoanSection } from "../../app/components/wealth/planning/loan";
import { LotsSection } from "../../app/components/wealth/planning/lots";
import { TaxSection } from "../../app/components/wealth/planning/tax";
import { money } from "../wealth/format";
import { DEFAULT_PLANNING_SETTINGS } from "../wealth/types";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("../../app/components/wealth/planning/chart", () => ({
    PlanningChart: ({ label }: { label: string }) => (
        <div role="img" aria-label={label} />
    ),
}));
const mocks = vi.hoisted(() => ({
    currency: "AUD",
    wealth: vi.fn(),
    plan: vi.fn(),
    save: vi.fn(),
}));
vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: mocks.currency,
        instanceName: "Stash",
        brandfetchClientId: "",
    }),
}));
vi.mock("@/lib/wealth/client", () => ({
    useWealth: mocks.wealth,
    useWealthCommand: () => mocks.save,
}));
vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlan: mocks.plan,
}));

let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
beforeEach(() => {
    vi.clearAllMocks();
    mocks.currency = "AUD";
    mocks.save.mockResolvedValue(undefined);
    mocks.wealth.mockReturnValue({
        data: {
            reportingCurrency: "AUD",
            summary: {
                investable: 200000,
                incomplete: false,
                excludedCurrencies: [],
            },
            planning: {
                ...DEFAULT_PLANNING_SETTINGS,
                annualIncome: 90000,
                annualExpenses: 45000,
                currentAge: 35,
                retirementAge: 65,
            },
        },
        error: null,
    });
    mocks.plan.mockReturnValue({
        data: {
            currency: "AUD",
            annualIncome: 80000,
            annualExpenses: 40000,
            incomplete: false,
        },
        error: null,
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
async function render(node: ReactNode) {
    await act(async () => root.render(node));
}

/** Advance jsdom history and wait for the subscribed tab state to update. */
const traverseHistory = async (
    direction: "back" | "forward",
): Promise<void> => {
    await act(async () => {
        const popped = new Promise<void>((resolve) => {
            window.addEventListener("popstate", () => resolve(), {
                once: true,
            });
        });
        window.history[direction]();
        await popped;
    });
};

function button(text: string) {
    const found = Array.from(
        container.querySelectorAll<HTMLButtonElement>("button"),
    ).find((element) => element.textContent?.trim() === text);
    if (!found) throw new Error(`Missing button: ${text}`);

    return found;
}
function input(label: string, scope: ParentNode = container) {
    const field = Array.from(
        scope.querySelectorAll<HTMLInputElement>("input"),
    ).find((element) =>
        Array.from(element.labels ?? []).some(
            (fieldLabel) =>
                Array.from(fieldLabel.childNodes)
                    .filter((node) => node.nodeType === Node.TEXT_NODE)
                    .map((node) => node.textContent)
                    .join("")
                    .trim() === label,
        ),
    );
    if (!(field instanceof HTMLInputElement))
        throw new Error(`Missing input: ${label}`);

    return field;
}
async function enter(
    label: string,
    value: string,
    scope: ParentNode = container,
) {
    await act(async () => {
        const field = input(label, scope);
        field.value = value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function check(label: string) {
    const field = Array.from(
        container.querySelectorAll<HTMLElement>('[role="checkbox"]'),
    ).find((element) => element.getAttribute("aria-label") === label);
    if (!field) throw new Error(`Missing checkbox: ${label}`);
    await act(async () => field.click());
}
async function choose(label: string, option: string) {
    const fieldLabel = Array.from(container.querySelectorAll("label")).find(
        (element) => element.textContent?.trim() === label,
    );
    const trigger = fieldLabel && document.getElementById(fieldLabel.htmlFor);
    if (!(trigger instanceof HTMLButtonElement))
        throw new Error(`Missing select: ${label}`);
    await act(async () => trigger.click());
    const choice = Array.from(
        document.querySelectorAll<HTMLElement>('[role="option"]'),
    ).find((element) => element.textContent?.trim() === option);
    if (!choice) throw new Error(`Missing option: ${option}`);
    await act(async () => choice.click());
}
function metric(label: string) {
    const term = Array.from(container.querySelectorAll("dt")).find(
        (element) => element.textContent === label,
    );

    return term?.nextElementSibling?.textContent;
}

describe("planning scenarios", () => {
    it.each(["AUD", "NZD", "USD"])(
        "saves a %s FIRE scenario with matching connected data and keeps its manual draft after a default change",
        async (currency) => {
            mocks.currency = currency;
            mocks.wealth.mockReturnValue({
                data: {
                    reportingCurrency: currency,
                    summary: {
                        investable: 200000,
                        incomplete: false,
                        excludedCurrencies: [],
                    },
                    planning: {
                        ...DEFAULT_PLANNING_SETTINGS,
                        currency,
                        annualIncome: 90000,
                        annualExpenses: 45000,
                    },
                },
                error: null,
            });
            mocks.plan.mockReturnValue({
                data: {
                    currency,
                    annualIncome: 80000,
                    annualExpenses: 40000,
                    incomplete: false,
                },
                error: null,
            });
            await render(<FireSection />);
            expect(metric("Accessible FIRE target")).toBe(
                money(1000000, currency),
            );
            expect(container.textContent).toContain(
                `Scenario currency: ${currency}`,
            );
            await act(async () => button("Save assumptions").click());
            expect(mocks.save.mock.calls[0][0].settings).toMatchObject({
                currency,
                annualIncome: 80000,
                annualExpenses: 40000,
            });
            await act(async () => button("Load saved assumptions").click());
            expect(input("Annual take-home income").value).toBe("90,000");
            await enter("Annual take-home income", "95000");
            await enter("Accessible portfolio", "123000");
            mocks.currency = currency === "AUD" ? "USD" : "AUD";
            mocks.wealth.mockReturnValue({
                data: {
                    reportingCurrency: mocks.currency,
                    planning: {
                        ...DEFAULT_PLANNING_SETTINGS,
                        currency: mocks.currency,
                    },
                    summary: {
                        investable: 999999,
                        incomplete: false,
                        excludedCurrencies: [],
                    },
                },
                error: null,
            });
            mocks.plan.mockReturnValue({
                data: {
                    currency: mocks.currency,
                    annualIncome: 999999,
                    annualExpenses: 99999,
                    incomplete: false,
                },
                error: null,
            });
            await render(<FireSection />);
            expect(input("Annual take-home income").value).toBe("95,000");
            expect(input("Accessible portfolio").value).toBe("123,000");
            expect(metric("Annual saving")).toBe(money(50000, currency));
            expect(button("Load saved assumptions").disabled).toBe(true);
            await act(async () => button("Save assumptions").click());
            expect(mocks.save.mock.calls[1][0].settings).toMatchObject({
                currency,
                annualIncome: 95000,
                annualExpenses: 45000,
            });
        },
    );

    it("refuses connected figures from another currency and keeps manual scenarios available", async () => {
        mocks.currency = "NZD";
        await render(<FireSection />);
        expect(metric("Accessible FIRE target")).toBeUndefined();
        expect(button("Save assumptions").disabled).toBe(true);
        expect(button("Load saved assumptions").disabled).toBe(true);
        expect(container.textContent).toContain(
            "Your connected budget is in AUD. This scenario remains in NZD.",
        );
        await choose("Income and spending source", "Enter a scenario");
        await enter("Annual take-home income", "60000");
        await enter("Annual spending", "30000");
        expect(metric("Annual saving")).toBe(money(30000, "NZD"));
        await act(async () => button("Save assumptions").click());
        expect(mocks.save.mock.calls[0][0].settings.currency).toBe("NZD");
        expect(container.textContent).toContain(
            "Superannuation projections are currently available for AUD scenarios only.",
        );
    });

    it("drops tracked projection results when a refresh returns a different currency", async () => {
        await render(<FireSection />);
        await choose(
            "Accessible portfolio source",
            "Tracked AUD investable assets",
        );
        expect(metric("Accessible FIRE target")).toBe(money(1000000, "AUD"));
        mocks.wealth.mockReturnValue({
            data: {
                reportingCurrency: "NZD",
                summary: {
                    investable: 900000,
                    incomplete: false,
                    excludedCurrencies: [],
                },
                planning: { ...DEFAULT_PLANNING_SETTINGS, currency: "NZD" },
            },
            error: null,
        });
        await render(<FireSection />);
        expect(metric("Accessible FIRE target")).toBeUndefined();
        expect(container.textContent).toContain(
            "The tracked portfolio is unavailable or incomplete.",
        );
        expect(container.textContent).not.toContain(money(900000, "AUD"));
        expect(button("Save assumptions").disabled).toBe(true);
        expect(button("Load saved assumptions").disabled).toBe(true);
    });

    it("loads calculators on selection and retains their drafts across tabs", async () => {
        window.history.replaceState({}, "", "/planning");
        await render(<PlanningPage />);

        // The default page renders Salary & tax without mounting either calculator.
        expect(container.querySelector("h1")?.textContent).toBe("Planning");
        expect(container.textContent).not.toContain("Annual interest rate");
        expect(mocks.wealth).not.toHaveBeenCalled();
        expect(mocks.plan).not.toHaveBeenCalled();

        const tax = button("Salary & tax");
        const fire = button("Financial independence");
        await act(async () => {
            tax.focus();
            tax.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "ArrowRight",
                    bubbles: true,
                }),
            );
        });
        expect(document.activeElement).toBe(fire);
        expect(tax.getAttribute("aria-selected")).toBe("true");
        expect(mocks.wealth).not.toHaveBeenCalled();

        await enter("Salary or pay rate", "80,000.");
        await act(async () => button("Loan payoff").click());
        await act(async () => vi.dynamicImportSettled());
        await enter("Annual interest rate", "6.");
        expect(mocks.wealth).not.toHaveBeenCalled();
        expect(mocks.plan).not.toHaveBeenCalled();

        // FIRE starts its connected queries only after the tab is selected.
        await act(async () => button("Financial independence").click());
        await act(async () => vi.dynamicImportSettled());
        expect(mocks.wealth).toHaveBeenCalledWith(1, "planning");
        expect(mocks.plan).toHaveBeenCalled();
        await enter("Accessible portfolio", "123000");

        await act(async () => button("Salary & tax").click());
        expect(input("Salary or pay rate").value).toBe("80,000.");

        await act(async () => button("Loan payoff").click());
        expect(input("Annual interest rate").value).toBe("6.");

        await act(async () => button("Financial independence").click());
        expect(input("Accessible portfolio").value).toBe("123,000");
    });

    it("opens a direct loan hash and restores the active tool through browser history", async () => {
        window.history.replaceState({}, "", "/planning?from=budget#loan");

        // URL fragments reach the client only, so the server still renders tax.
        const serverMarkup = renderToString(<PlanningPage />);
        expect(serverMarkup).toContain("Salary or pay rate");
        expect(serverMarkup).not.toContain("Annual interest rate");

        await render(<PlanningPage />);
        await act(async () => vi.dynamicImportSettled());

        expect(button("Loan payoff").getAttribute("aria-selected")).toBe(
            "true",
        );
        await enter("Annual interest rate", "6.");
        expect(mocks.wealth).not.toHaveBeenCalled();

        await act(async () => button("Salary & tax").click());
        expect(window.location.search).toBe("?from=budget");
        expect(window.location.hash).toBe("#tax");

        await traverseHistory("back");
        expect(button("Loan payoff").getAttribute("aria-selected")).toBe(
            "true",
        );
        expect(input("Annual interest rate").value).toBe("6.");

        await traverseHistory("forward");
        expect(button("Salary & tax").getAttribute("aria-selected")).toBe(
            "true",
        );
    });

    it("calculates annual tax with editable assumptions and removes estimates for an invalid amount", async () => {
        await render(<TaxSection />);
        await enter("Salary or pay rate", "80000");
        expect(metric("Annual cash after tax")).toBe("$64,200.00");
        expect(container.textContent).toContain("AUD · 2026-27");
        expect(container.querySelectorAll("summary").length).toBeGreaterThan(5);
        await enter("Salary or pay rate", "");
        expect(metric("Annual cash after tax")).toBeUndefined();
        expect(container.querySelector('[role="alert"]')?.textContent).toMatch(
            /salary/i,
        );
        expect(mocks.wealth).not.toHaveBeenCalled();
        expect(mocks.plan).not.toHaveBeenCalled();
    });

    it("updates study loan repayments and preserves the scenario when advanced controls are closed", async () => {
        await render(<TaxSection />);
        await enter("Salary or pay rate", "100000");
        await check("I have a HELP, VSL, SSL, TSL or other study loan");
        await enter("Outstanding repayable study debt", "20000");
        expect(metric("Annual cash after tax")).toBe("$73,379.20");
        await enter("Days with appropriate hospital cover", "0");
        await enter("Salary or pay rate", "120000");
        expect(container.textContent).toContain("Medicare levy surcharge");
        await act(async () => button("Reset scenario").click());
        expect(input("Salary or pay rate").value).toBe("0");
        expect(metric("Annual cash after tax")).toBe("$0.00");
    });

    it("adds and removes overtime and recalculates a different residency profile", async () => {
        await render(<TaxSection />);
        await enter("Salary or pay rate", "112000");
        await check("Salary includes employer super");
        expect(metric("Annual cash after tax")).toBe("$77,800.00");
        await act(async () => button("Add overtime").click());
        await enter("Hours per week", "2");
        await enter("Overtime rate", "50");
        expect(metric("Annual cash after tax")).toBe("$81,336.00");
        await act(async () => button("Remove overtime 1").click());
        expect(metric("Annual cash after tax")).toBe("$77,800.00");
        await choose("Tax category", "Foreign resident");
        expect(metric("Annual cash after tax")).toBe("$70,000.00");
        expect(container.querySelector('[role="alert"]')).toBeNull();
    });

    it.each(["AUD", "NZD", "USD"])(
        "paginates the %s payoff schedule and preserves currency when the default changes",
        async (currency) => {
            mocks.currency = currency;
            await render(<LoanSection />);
            await enter("Current balance", "3000");
            await enter("Monthly payment", "100");
            expect(metric("Payoff")).toBe("30 months");
            expect(metric("Total interest")).toBe(money(0, currency));
            mocks.currency = currency === "AUD" ? "USD" : "AUD";
            await render(<LoanSection />);
            expect(metric("Total interest")).toBe(money(0, currency));
            expect(container.textContent).toContain(
                `Scenario currency: ${currency}`,
            );
            expect(container.querySelector("table")?.textContent).toContain(
                money(100, currency),
            );
            await act(async () => button("Next").click());
            expect(container.querySelector("tbody td")?.textContent).toBe("13");
            await enter("Extra monthly payment", "100");
            expect(metric("Payoff")).toBe("15 months");
            expect(container.querySelector("tbody td")?.textContent).toBe("1");
            expect(container.textContent).toContain("Page 1 of 2");
            await enter("Current balance", "");
            expect(metric("Payoff")).toBeUndefined();
            expect(container.querySelector("table")).toBeNull();
            expect(container.querySelector('[role="alert"]')).not.toBeNull();
        },
    );

    it("keeps incomplete connected plans explicit and allows loading a saved manual scenario", async () => {
        mocks.plan.mockReturnValue({
            data: {
                currency: "AUD",
                annualIncome: 80000,
                annualExpenses: 0,
                incomplete: true,
            },
            error: null,
        });
        await render(<FireSection />);
        expect(metric("Accessible FIRE target")).toBeUndefined();
        expect(button("Save assumptions").disabled).toBe(true);
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("Complete the missing amounts in Budget");
        await act(async () => button("Load saved assumptions").click());
        expect(input("Annual take-home income").value).toBe("90,000");
        expect(input("Annual spending").value).toBe("45,000");
        expect(input("Current age").value).toBe("35");
        expect(metric("Accessible FIRE target")).toBe("$1,125,000.00");
        expect(button("Save assumptions").disabled).toBe(false);
    });

    it("reuses the FIRE request identity after failure and saves only assumptions", async () => {
        mocks.save.mockRejectedValueOnce(new Error("Connection interrupted"));
        await render(<FireSection />);
        await enter("Accessible portfolio", "123000");
        await act(async () => button("Save assumptions").click());
        expect(container.querySelector('[role="alert"]')?.textContent).toBe(
            "Connection interrupted",
        );
        const command = mocks.save.mock.calls[0][0];
        expect(command).toEqual({
            action: "planning.save",
            settings: {
                ...DEFAULT_PLANNING_SETTINGS,
                annualIncome: 80000,
                annualExpenses: 40000,
            },
            requestId: expect.stringMatching(/^[\da-f-]{36}$/),
        });
        await act(async () => button("Save assumptions").click());
        expect(mocks.save.mock.calls[1][0]).toEqual(command);
        expect(container.textContent).toContain("Planning assumptions saved.");
        expect(input("Accessible portfolio").value).toBe("123,000");
        await enter("Current age", "31");
        await act(async () => button("Save assumptions").click());
        expect(mocks.save.mock.calls[2][0].settings.currentAge).toBe(31);
        expect(mocks.save.mock.calls[2][0].requestId).not.toBe(
            command.requestId,
        );
    });

    it.each(["AUD", "NZD", "USD"])(
        "keeps %s FIFO scenarios local and requires a complete history before showing gains",
        async (currency) => {
            mocks.currency = currency;
            await render(<LotsSection />);
            await act(async () =>
                button("Explore realised gains with a FIFO scenario").click(),
            );
            expect(container.textContent).toContain(
                "This local scenario does not read your account history.",
            );
            await act(async () => button("Add trade").click());
            await enter("Units", "10");
            await enter("Unit price", "20");
            await act(async () => button("Add trade").click());
            const sale = container.querySelectorAll("fieldset")[1];
            const tradeType =
                sale.querySelector<HTMLButtonElement>('[role="combobox"]');
            if (!tradeType) throw new Error("Trade type missing");
            await act(async () => tradeType.click());
            const sell = Array.from(
                document.querySelectorAll<HTMLElement>('[role="option"]'),
            ).find((element) => element.textContent?.trim() === "Sell");
            if (!sell) throw new Error("Sell option missing");
            await act(async () => sell.click());
            await enter("Units", "5", sale);
            await enter("Unit price", "30", sale);
            expect(metric("Realised gain / loss")).toBeUndefined();
            await check(
                "This is the complete acquisition and disposal history for this scenario",
            );
            expect(metric("Realised gain / loss")).toBe(money(50, currency));
            expect(container.querySelector("table")?.textContent).toContain(
                money(100, currency),
            );
            expect(container.querySelector("table")?.textContent).toContain(
                money(150, currency),
            );
            mocks.currency = currency === "AUD" ? "USD" : "AUD";
            await render(<LotsSection />);
            expect(metric("Realised gain / loss")).toBe(money(50, currency));
            expect(container.textContent).toContain(
                `Scenario currency: ${currency}`,
            );
            await enter("Units", "");
            expect(metric("Realised gain / loss")).toBeUndefined();
            expect(container.querySelector('[role="alert"]')).toBeNull();
            await check(
                "This is the complete acquisition and disposal history for this scenario",
            );
            expect(container.querySelector('[role="alert"]')).not.toBeNull();
            await act(async () => button("Remove").click());
            await act(async () => button("Remove").click());
            expect(container.textContent).toContain("Build a trade scenario");
            expect(mocks.wealth).not.toHaveBeenCalled();
            expect(mocks.plan).not.toHaveBeenCalled();
            expect(mocks.save).not.toHaveBeenCalled();
        },
    );
});
