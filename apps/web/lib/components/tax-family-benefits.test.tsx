import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import { TaxAssumptions } from "../../app/components/wealth/planning/tax/assumptions";
import { TaxFamilyBenefits } from "../../app/components/wealth/planning/tax/family-benefits";
import { TaxResults } from "../../app/components/wealth/planning/tax/results";
import { useTaxScenario } from "../../app/components/wealth/planning/tax/use-scenario";

let root: Root;
let container: HTMLDivElement;
function Harness() {
    const state = useTaxScenario();

    return (
        <>
            <button
                type="button"
                onClick={() => state.update("salary", 200000)}
            >
                High income
            </button>
            <button type="button" onClick={state.reset}>
                Reset
            </button>
            <button
                type="button"
                onClick={() => state.update("exemptForeignIncome", 30_000)}
            >
                Exempt foreign employment
            </button>
            <button
                type="button"
                onClick={() => state.update("exemptForeignIncome", 0)}
            >
                Clear exempt foreign employment
            </button>
            <TaxAssumptions state={state} heading="Assumptions" notice={null} />
            <TaxResults state={state} heading="Tax estimate" />
            <TaxFamilyBenefits state={state.family} />
        </>
    );
}
beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<Harness />));
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
async function click(text: string) {
    const match = [
        ...container.querySelectorAll<HTMLElement>('button,[role="checkbox"]'),
    ].find(
        (el) =>
            el.getAttribute("aria-label") === text ||
            el.textContent?.trim() === text,
    );
    if (!match) throw new Error(`Missing control: ${text}`);
    await act(async () => match.click());
}
function amount(label: string) {
    return [...container.querySelectorAll("dt")].find(
        (el) => el.textContent === label,
    )?.nextElementSibling?.textContent;
}
it("requires eligibility confirmation, links current salary, and resets the household with the tax scenario", async () => {
    expect(amount("Part A · annual")).toBeUndefined();
    await click("Include a Family Tax Benefit estimate");
    await click("Add child");
    expect(amount("Part A · annual")).toBe("$0.00");
    await click(
        "Our family meets residence, waiting-period, care and child health requirements",
    );
    expect(amount("Part A · annual")).toBe("$6,139.30");
    expect(amount("Part A year-end supplement")).toBe("$0.00");
    await click(
        "Income confirmation, tax lodgement and reconciliation requirements for supplements are met",
    );
    expect(amount("Part A year-end supplement")).toBe("$970.90");
    await click("High income");
    expect(amount("Part A · annual")).toBe("$0.00");
    await click("Reset");
    expect(amount("Part A · annual")).toBeUndefined();
    await click("Include a Family Tax Benefit estimate");
    expect(container.querySelector("fieldset")).toBeNull();
});
it("removes the result when a child amount is incomplete and reports missing child-support allocations", async () => {
    await click("Include a Family Tax Benefit estimate");
    await click("Add child");
    const field = container.querySelector<HTMLInputElement>(
        'input[inputmode="decimal"]',
    );
    if (!field) throw new Error("Missing household amount");
    await act(async () => {
        field.value = "";
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "valid household income",
    );
    expect(amount("Part A · annual")).toBeUndefined();
    await act(async () => {
        field.value = "0";
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Add child-support case");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        "identify its children",
    );
    await click("Remove case 1");
    expect(container.querySelector('[role="alert"]')).toBeNull();
});

it("removes tax exports and family benefits when foreign employment makes the scenario unsupported", async () => {
    await click("Include a Family Tax Benefit estimate");
    await click("Add child");
    await click(
        "Our family meets residence, waiting-period, care and child health requirements",
    );
    expect(amount("Part A · annual")).toBe("$6,139.30");
    expect(container.textContent).toContain("Copy estimate");

    await click("Exempt foreign employment");
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
        "exempt foreign employment income needs a separate assessment",
    );
    expect(amount("Part A · annual")).toBeUndefined();
    expect(container.textContent).not.toContain("Copy estimate");
    expect(container.textContent).not.toContain("Download CSV");
    expect(container.textContent).not.toContain("Print estimate");
    expect(container.textContent).not.toContain("Annual cash after tax");

    await click("Clear exempt foreign employment");
    expect(amount("Part A · annual")).toBe("$6,139.30");
    expect(container.textContent).toContain("Copy estimate");
});
