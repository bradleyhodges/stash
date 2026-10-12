import {
    aggregateCashFlow,
    type CashFlow,
    cashFlowDiagram,
    cashFlowFilters,
    currentFlowMonth,
    type FlowEntry,
    flowBucket,
    leadingCategories,
} from "@repo/database/transactions/cash-flow";
import { describe, expect, it } from "vitest";

const q = { from: "2026-10-01", to: "2026-10-09", account: "", search: "" };
const coverage: CashFlow["coverage"] = {
    transfers: 0,
    ignored: 0,
    unavailable: 0,
    excludedCurrencyCount: 0,
    excludedCurrencies: [],
    latestObservation: null,
};
const row = (
    cents: number,
    source: FlowEntry["source"] = "other",
    category = "Groceries",
): FlowEntry => ({ cents, source, category, date: "2026-10-02" });
describe("cash-flow accounting", () => {
    it("retains distinct accounts and source records when aggregating equal labels", () => {
        const account = {
            type: "account",
            id: "bank",
            href: "/accounts/bank",
        } as const;
        const source = {
            type: "employment",
            id: "job",
            href: "/income/employment/job",
        } as const;
        const entry = { ...row(100, "employment"), links: { account, source } };
        const flow = aggregateCashFlow(
            [
                entry,
                entry,
                {
                    ...entry,
                    links: {
                        account: {
                            ...account,
                            id: "other",
                            href: "/accounts/other",
                        },
                        source,
                    },
                },
            ],
            q,
            coverage,
        );
        expect(flow.sources[0]).toMatchObject({
            amount: 3,
            count: 3,
            links: {
                accounts: [
                    account,
                    { ...account, id: "other", href: "/accounts/other" },
                ],
                sources: [source],
            },
        });
    });
    it("keeps decimal totals exact and distinguishes sources from expenses", () => {
        const flow = aggregateCashFlow(
            [
                row(10, "employment"),
                row(20, "rental"),
                row(5),
                row(-15),
                row(-2, "other", "Fees"),
            ],
            q,
            coverage,
        );
        expect(flow).toMatchObject({
            inflow: 0.35,
            outflow: 0.17,
            net: 0.18,
            count: 5,
            interval: "day",
        });
        expect(flow.sources).toMatchObject([
            { name: "Rental income", amount: 0.2, count: 1 },
            { name: "Employment", amount: 0.1, count: 1 },
            { name: "Other credits", amount: 0.05, count: 1 },
        ]);
        expect(flow.points).toHaveLength(9);
        expect(flow.points[1]).toMatchObject({
            inflow: 0.35,
            outflow: 0.17,
            net: 0.18,
        });
        expect(flow.points[0]).toMatchObject({ inflow: 0, outflow: 0 });
    });
    it.each([
        [500, -300],
        [200, -600],
        [0, -600],
        [200, 0],
        [200, -200],
    ])("conserves Sankey flows for %i in and %i out", (income, expense) => {
        const flow = aggregateCashFlow(
            [row(income, "employment"), row(expense)],
            q,
            coverage,
        );
        const diagram = cashFlowDiagram(flow);
        const incoming = diagram.links
            .filter((l) => l.target === 0)
            .reduce((sum, l) => sum + l.value, 0);
        const outgoing = diagram.links
            .filter((l) => l.source === 0)
            .reduce((sum, l) => sum + l.value, 0);
        expect(incoming).toBe(outgoing);
        expect(incoming).toBe(Math.max(flow.inflow, flow.outflow));
        expect(diagram.links.every((l) => l.value > 0)).toBe(true);
        expect(
            diagram.nodes.filter((n) => n.kind === "shortfall"),
        ).toHaveLength(flow.net < 0 ? 1 : 0);
    });
    it("does not invent flows in an empty period or accept out-of-period/invalid entries", () => {
        const flow = aggregateCashFlow(
            [{ ...row(100), date: "2026-09-30" }, row(Number.NaN), row(0)],
            q,
            coverage,
        );
        expect(flow.count).toBe(0);
        expect(cashFlowDiagram(flow)).toEqual({ nodes: [], links: [] });
    });
    it("rolls small categories together without losing amounts or transaction counts", () => {
        const categories = Array.from({ length: 8 }, (_, i) => ({
            name: `Category ${i}`,
            amount: (8 - i) / 100,
            count: 2,
        }));
        const compact = leadingCategories(categories);
        expect(compact).toHaveLength(6);
        expect(compact.at(-1)).toEqual({
            name: "Remaining categories",
            amount: 0.06,
            count: 6,
        });
        expect(
            compact.reduce((sum, r) => sum + Math.round(r.amount * 100), 0),
        ).toBe(36);
    });
    it("uses Monday weeks and clips first/last buckets to the selected dates", () => {
        expect(flowBucket("2026-10-11", "week")).toBe("2026-10-05");
        expect(flowBucket("2026-10-12", "week")).toBe("2026-10-12");
        const flow = aggregateCashFlow(
            [],
            { ...q, from: "2026-08-01" },
            coverage,
        );
        expect(flow.interval).toBe("week");
        expect(flow.points[0]).toMatchObject({
            date: "2026-08-01",
            end: "2026-08-02",
        });
        expect(flow.points.at(-1)).toMatchObject({
            date: "2026-10-05",
            end: "2026-10-09",
        });
    });
    it("uses monthly buckets for long ranges, including leap days", () => {
        const flow = aggregateCashFlow(
            [],
            { ...q, from: "2024-02-15", to: "2024-12-02" },
            coverage,
        );
        expect(flow.interval).toBe("month");
        expect(flow.points[0]?.end).toBe("2024-02-29");
        expect(flow.points.at(-1)?.end).toBe("2024-12-02");
    });
    it("validates real dates, rejects owner injection and unbounded queries", () => {
        for (const invalid of [
            { ...q, from: "" },
            { ...q, to: "2026-02-30" },
            { ...q, to: "2025-10-01" },
            { ...q, to: "2027-10-02" },
            { ...q, user: "victim" },
        ])
            expect(cashFlowFilters.safeParse(invalid).success).toBe(false);
        expect(
            cashFlowFilters.safeParse({ ...q, to: "2027-10-01" }).success,
        ).toBe(true);
        expect(currentFlowMonth(new Date("2026-09-30T16:00:00Z"))).toEqual({
            from: "2026-10-01",
            to: "2026-10-01",
        });
    });
});
