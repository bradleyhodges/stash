import type { WealthSnapshotDetails } from "@repo/database/wealth/snapshot-details";
import { act, type ReactNode } from "react";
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

import { HistoryPage } from "../../app/components/wealth/history/history-page";
import { SnapshotTable } from "../../app/components/wealth/history/snapshot-table";
import type { Snapshot } from "../wealth/types";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/wealth/client", () => ({ useWealth: mocks.query }));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));

const details: WealthSnapshotDetails = {
    version: 1,
    assets: [
        {
            id: "property-saved",
            name: "Saved home name",
            currency: "AUD",
            kind: "property",
            purchaseValue: 500000,
            currentValue: 600000,
            valuationDate: "2026-09-15",
            isPrimaryResidence: true,
            otherType: null,
            quantityGrams: null,
        },
        {
            id: "vehicle-saved",
            name: "Saved car",
            currency: "AUD",
            kind: "vehicle",
            purchaseValue: 30000,
            currentValue: 25000,
            valuationDate: "2026-09-01",
            isPrimaryResidence: false,
            otherType: null,
            quantityGrams: null,
        },
        {
            id: "other-saved",
            name: "Saved gold",
            currency: "AUD",
            kind: "other",
            purchaseValue: 4000,
            currentValue: 5000,
            valuationDate: "2026-10-01",
            isPrimaryResidence: false,
            otherType: "gold",
            quantityGrams: 31.1,
        },
    ],
    accounts: [
        {
            id: "loan-bank",
            name: "Saved lender account",
            currency: "AUD",
            type: "loan",
            balance: null,
            observedAt: null,
            freshness: null,
            includedInTotals: false,
        },
        {
            id: "foreign-bank",
            name: "US savings",
            currency: "USD",
            type: "savings",
            balance: 100,
            observedAt: "2026-09-30T12:00:00Z",
            freshness: "fresh",
            includedInTotals: false,
        },
    ],
    holdings: [
        {
            id: "holding-saved",
            name: "Saved fund",
            symbol: "ASX:SAVED",
            type: "etf",
            currency: "AUD",
            units: 2.5,
            currentPrice: 100,
            currentValue: 250,
            priceDate: "2026-09-30",
        },
    ],
    superAccounts: [
        {
            id: "super-saved",
            name: "Saved super fund",
            currency: "AUD",
            balance: 80000,
            balanceDate: "2026-09-28",
        },
    ],
    liabilities: [
        {
            id: "loan-saved",
            name: "Saved home loan",
            currency: "AUD",
            type: "mortgage",
            balance: null,
            startBalance: 450000,
            interestRate: 5.75,
            repaymentAmount: 2200,
            repaymentFrequency: "month",
            startDate: "2020-01-01",
            endDate: "2050-01-01",
            nextPaymentDate: "2026-10-15",
            rateType: "VARIABLE",
            repaymentType: "PRINCIPAL_AND_INTEREST",
            balanceSource: "bank",
            linkedAccountId: "loan-bank",
            observedAt: null,
        },
    ],
};
const snapshot: Snapshot = {
    id: "saved-month",
    date: "2026-10-01",
    currency: "AUD",
    assets: 630250,
    super: 80000,
    liabilities: 0,
    incomplete: true,
    excludedCurrencies: ["USD"],
    captureKind: "monthly",
    capturedAt: "2026-10-01T00:05:00Z",
    details,
};

let root: Root;
let container: HTMLDivElement;
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/history");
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

describe("automatic wealth history", () => {
    it("opens the saved monthly breakdown with original values, missing balances and exclusions", async () => {
        await render(<SnapshotTable snapshots={[snapshot]} />);
        expect(container.textContent).toContain("$710,250.00");
        expect(container.textContent).toContain(
            "Incomplete balances · Excludes USD",
        );
        expect(container.textContent).not.toContain("Saved home name");
        const trigger = container.querySelector<HTMLButtonElement>("button");
        if (!trigger) throw new Error("Monthly breakdown trigger missing");
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(trigger.getAttribute("aria-label")).toBe(
            "View monthly breakdown for 1 Oct 2026",
        );
        const content = document.getElementById(
            trigger.getAttribute("aria-controls") ?? "",
        );
        expect(content?.closest("tr")?.hidden).toBe(true);
        trigger.focus();
        await act(async () => trigger.click());
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
        expect(content?.closest("tr")?.hidden).toBe(false);
        expect(content?.textContent).toContain("Saved home name");
        expect(content?.textContent).toContain("Primary residence");
        expect(content?.textContent).toContain("$600,000.00");
        expect(content?.textContent).toContain("$500,000.00");
        expect(content?.textContent).toContain("Saved car");
        expect(content?.textContent).toContain("31.1 g");
        expect(content?.textContent).toContain("Through linked liability");
        expect(content?.textContent).toContain("Excluded (USD)");
        expect(content?.textContent).toContain("Not available");
        expect(content?.textContent).not.toContain("$0.00");
        expect(content?.textContent).toContain("ASX:SAVED");
        expect(content?.textContent).toContain("Saved super fund");
        expect(content?.textContent).toContain("5.75%");
        expect(content?.textContent).toContain("$2,200.00 monthly");
        expect(content?.textContent).toContain("1 Jan 2050");
        await act(async () => trigger.click());
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
        expect(content?.closest("tr")?.hidden).toBe(true);
        expect(document.activeElement).toBe(trigger);
    });

    it("keeps daily and legacy totals readable without inventing a saved breakdown", async () => {
        await render(
            <SnapshotTable
                snapshots={[
                    {
                        ...snapshot,
                        id: "daily",
                        captureKind: "daily",
                        details: null,
                    },
                    {
                        ...snapshot,
                        id: "legacy",
                        captureKind: undefined,
                        details: undefined,
                    },
                    { ...snapshot, id: "missing-month", details: null },
                ]}
            />,
        );
        expect(container.textContent).toContain("Daily total");
        expect(container.textContent).toContain("Recorded total");
        expect(container.textContent).toContain("Breakdown not available");
        expect(container.querySelectorAll("button")).toHaveLength(0);
        expect(
            [...container.querySelectorAll("thead th")].map(
                (node) => node.textContent,
            ),
        ).toEqual(["Date", "Net worth", "Assets", "Super", "Liabilities"]);
    });

    it("explains automatic capture and keeps monthly email settings available before the first record", async () => {
        mocks.query.mockReturnValue({
            data: { snapshots: [], valuations: [], liabilityPayments: [] },
            error: null,
            refetch: vi.fn(),
        });
        await render(<HistoryPage />);
        expect(container.textContent).toContain("Your history is starting");
        expect(container.textContent).toContain(
            "Totals are saved automatically each day.",
        );
        expect(container.textContent).toContain("first day of every month");
        expect(
            container.querySelector('a[href="/settings/notifications"]'),
        ).not.toBeNull();
        expect(container.textContent).not.toContain("Record snapshot");
    });
});
