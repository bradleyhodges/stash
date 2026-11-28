import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import { TaxPayrollTools } from "../../app/components/wealth/planning/tax/payroll-tools";
import { TaxScenario } from "../../app/components/wealth/planning/tax/scenario";
import {
    estimateTaxPlanning,
    INITIAL_TAX_PLANNING_INPUT,
    type TaxPlanningInput,
} from "../finance/tax-planning";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
let root: Root;
let container: HTMLDivElement;
const apply = vi.fn();
const initial: TaxPlanningInput = {
    ...INITIAL_TAX_PLANNING_INPUT,
    salary: 104000,
};
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => {
    apply.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
});
async function render(input: TaxPlanningInput = initial) {
    const estimate = estimateTaxPlanning(input);
    if (estimate.status !== "estimated") throw new Error("Invalid fixture");
    await act(async () =>
        root.render(
            <TaxPayrollTools
                input={input}
                estimate={estimate}
                onApplySalary={apply}
            />,
        ),
    );
}
function field(label: string) {
    const element = Array.from(
        container.querySelectorAll<HTMLInputElement>("input"),
    ).find((input) =>
        Array.from(input.labels ?? []).some(
            (item) =>
                Array.from(item.childNodes)
                    .filter((node) => node.nodeType === Node.TEXT_NODE)
                    .map((node) => node.textContent)
                    .join("")
                    .trim() === label,
        ),
    );
    if (!element) throw new Error(`Missing field ${label}`);

    return element;
}
async function enter(label: string, value: string) {
    await act(async () => {
        const element = field(label);
        element.value = value;
        element.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function click(label: string) {
    const element = Array.from(
        container.querySelectorAll<HTMLButtonElement>("button"),
    ).find((button) => button.textContent?.trim() === label);
    if (!element) throw new Error(`Missing button ${label}`);
    await act(async () => element.click());
}
async function check(label: string) {
    const element = container.querySelector<HTMLElement>(
        `[role="checkbox"][aria-label="${label}"]`,
    );
    if (!element) throw new Error(`Missing checkbox ${label}`);
    await act(async () => element.click());
}
async function choose(label: string, value: string) {
    const item = Array.from(container.querySelectorAll("label")).find(
        (item) => item.textContent?.trim() === label,
    );
    const trigger = item && document.getElementById(item.htmlFor);
    if (!(trigger instanceof HTMLButtonElement))
        throw new Error(`Missing select ${label}`);
    await act(async () => trigger.click());
    const option = Array.from(
        document.querySelectorAll<HTMLElement>('[role="option"]'),
    ).find((item) => item.textContent?.trim() === value);
    if (!option) throw new Error(`Missing option ${value}`);
    await act(async () => option.click());
}
function metric(label: string) {
    return Array.from(container.querySelectorAll("dt")).find(
        (item) => item.textContent === label,
    )?.nextElementSibling?.textContent;
}

describe("payroll, actual YTD and salary target tools", () => {
    it("uses the user's local civil date for the initial payday", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(2026, 9, 21, 0, 30));
        await render();
        expect(field("Payroll payment date").value).toBe("21/10/2026");
    });

    it("keeps the actuals cutoff independent from the estimated payroll date", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(2026, 9, 21, 0, 30));
        await render();
        await enter("Actual taxable pay to date", "12000");
        await enter("Payroll payment date", "18/11/2026");

        expect(field("Payroll payment date").value).toBe("18/11/2026");
        expect(field("Year-to-date figures through").value).toBe("21/10/2026");
    });
    it("retains payroll actuals while annual inputs are temporarily invalid", async () => {
        await act(async () =>
            root.render(
                <TaxScenario
                    headings={{
                        inputs: "Income",
                        assumptions: "Assumptions",
                        results: "Results",
                    }}
                    assumptions={null}
                    sources={null}
                    lots={null}
                />,
            ),
        );
        await enter("Actual taxable pay to date", "12000");
        await enter("Salary or pay rate", "");
        expect(field("Actual taxable pay to date").value).toBe("12,000");
        const suggestion = Array.from(
            container.querySelectorAll("button"),
        ).find(
            (button) =>
                button.textContent?.trim() ===
                "Use regular pay from annual scenario",
        );
        expect(suggestion?.disabled).toBe(true);
        await enter("Salary or pay rate", "104000");
        expect(field("Actual taxable pay to date").value).toBe("12,000");
        expect(suggestion?.disabled).toBe(false);
        await click("Reset scenario");
        expect(field("Actual taxable pay to date").value).toBe("");
    });
    it("uses employer declarations and hides an invalid withholding result", async () => {
        await render();
        await enter("Taxable cash pay each period", "2000");
        const threshold = metric("PAYG tax withheld");
        await check("Claim the tax-free threshold from this employer");
        expect(metric("PAYG tax withheld")).not.toBe(threshold);
        await check(
            "TFN supplied, exempt, or application within the permitted period",
        );
        expect(metric("Total withheld per pay")).toBe("$940.00");
        await enter("Extra tax withheld each pay", "2001");
        expect(metric("Total withheld per pay")).toBeUndefined();
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("exceeds this payment");
    });
    it("requires entered actuals and projects only future dated payments", async () => {
        await render();
        expect(metric("Projected taxable pay")).toBeUndefined();
        await choose("Payroll frequency", "Weekly");
        await enter("Year-to-date figures through", "31/12/2026");
        await enter("Next expected pay date", "07/01/2027");
        await enter("Actual taxable pay to date", "52000");
        expect(metric("Projected taxable pay")).toBeUndefined();
        await enter("Actual tax withheld to date", "13000");
        expect(metric("Remaining forecast pays")).toBe("25");
        expect(metric("Projected taxable pay")).toBe("$102,000.00");
        await enter("Actual tax withheld to date", "");
        expect(metric("Projected taxable pay")).toBeUndefined();
    });
    it("applies a reviewed target salary and invalidates it when the annual scenario changes", async () => {
        await render();
        await enter("Target take-home pay", "80000");
        await click("Calculate target salary");
        expect(metric("Resulting annual take-home")).toBe("$80,000.00");
        expect(container.textContent).toContain(
            "100% work and no purchased leave",
        );
        await click("Use this salary");
        expect(apply).toHaveBeenCalledWith(expect.any(Number));
        await render({ ...initial, interest: 5000 });
        expect(metric("Annual base salary")).toBeUndefined();
    });
    it("resets local payroll, actuals and target drafts together", async () => {
        await render();
        await enter("Taxable cash pay each period", "3000");
        await enter("Actual taxable pay to date", "12000");
        await enter("Target take-home pay", "60000");
        await click("Calculate target salary");
        await click("Reset pay tools");
        expect(field("Taxable cash pay each period").value).toBe("4,000");
        expect(field("Actual taxable pay to date").value).toBe("");
        expect(field("Target take-home pay").value).toBe("");
        expect(metric("Annual base salary")).toBeUndefined();
    });
    it("resets drafts and clamps the initial payment date when changing year", async () => {
        await render();
        await enter("Actual taxable pay to date", "12000");
        await render({ ...initial, year: "2025-26" });
        expect(field("Actual taxable pay to date").value).toBe("");
        expect(container.textContent).toContain("Optional tools for 2025-26");
        expect(field("Payroll payment date").value).toMatch(
            /\d{2}\/\d{2}\/202[56]/,
        );
    });
});
