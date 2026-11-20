import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { NetWorthHero } from "../../app/components/wealth/overview/net-worth-hero";
import type { NetWorthPoint } from "../wealth/overview";
import type { Snapshot } from "../wealth/types";

vi.mock("../../app/components/wealth/overview/charts", () => ({
    NetWorthPlot: ({ points }: { points: NetWorthPoint[] }) => (
        <div data-testid="net-worth-plot">
            {points.map((point) => (
                <span key={point.date}>{point.date}</span>
            ))}
        </div>
    ),
}));

/** Build saved daily totals without depending on the current portfolio's quality. */
const snapshot = (date: string, incomplete = true): Snapshot => ({
    id: date,
    date,
    currency: "AUD",
    assets: 100,
    liabilities: 20,
    super: 50,
    incomplete,
    excludedCurrencies: [],
});

/** Render the history section independently of network requests and chart layout. */
const renderHistory = (snapshots: Snapshot[]) =>
    renderToStaticMarkup(
        <NetWorthHero
            netWorth={130}
            incomplete={false}
            snapshots={snapshots}
            partial={false}
            sheet={{ own: [], owe: [], ownTotal: 0, oweTotal: 0, cash: 0 }}
            currency="AUD"
        />,
    );

describe("overview saved net-worth history", () => {
    it("shows both saved dates and explains their quality instead of claiming history has not started", () => {
        const html = renderHistory([
            snapshot("2026-11-04"),
            snapshot("2026-11-05"),
        ]);

        expect(html).toContain('data-testid="net-worth-plot"');
        expect(html).toContain("2026-11-04");
        expect(html).toContain("2026-11-05");
        expect(html).toContain("Saved totals include missing or older values");
        expect(html).toContain("Change is unavailable for this period");
        expect(html).not.toContain("Your history is starting");
        expect(html).not.toContain("No change");
    });

    it("acknowledges a first incomplete snapshot", () => {
        const html = renderHistory([snapshot("2026-11-05")]);

        expect(html).toContain("Your first saved total");
        expect(html).toContain("Saved totals include missing or older values");
        expect(html).not.toContain("Your history is starting");
    });

    it("retains the genuine empty state and complete-history comparisons", () => {
        expect(renderHistory([])).toContain("Your history is starting");

        const html = renderHistory([
            snapshot("2026-11-04", false),
            snapshot("2026-11-05", false),
        ]);

        expect(html).toContain("No change");
        expect(html).not.toContain(
            "Saved totals include missing or older values",
        );
    });
});
