import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    queryOne: vi.fn(),
    spending: vi.fn(),
    accountCount: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: () => ({}) }));
vi.mock("@repo/database/drizzle/query", async (original) => ({
    ...(await original<typeof import("@repo/database/drizzle/query")>()),
    queryOne: mocks.queryOne,
}));

import { PgDialect } from "@repo/database/drizzle/query";

vi.mock("@repo/notifications/repository/spending", async (importOriginal) => ({
    ...(await importOriginal<
        typeof import("@repo/notifications/repository/spending")
    >()),
    spending: mocks.spending,
    accountCount: mocks.accountCount,
}));

import { renderNotification } from "@repo/email/notification";
import {
    type Digest,
    digestSchema,
    type WealthMetric,
    wealthChange,
} from "@repo/notifications/digest";
import { emailProps } from "@repo/notifications/message";
import { buildDigest } from "@repo/notifications/repository/digest";
import { settingsSchema } from "@repo/notifications/schemas";

const opening = {
    date: "2026-08-31",
    value: 700,
    assets: 1000,
    liabilities: 500,
    super: 200,
    incomplete: false,
    excludedCurrencies: [],
};
const closing = {
    ...opening,
    date: "2026-09-30",
    value: 900,
    assets: 1100,
    liabilities: 450,
    super: 250,
};
const digest: Digest = {
    month: "2026-09-01",
    end: "2026-09-30",
    currency: "AUD",
    spend: 125,
    previousSpend: 100,
    count: 1,
    accountCount: 1,
    excludedCurrencies: [],
    unknownAmounts: 0,
    observedAt: null,
    opening,
    closing,
    categories: [],
    merchants: [],
    purchases: [],
};
const app = settingsSchema.parse({
    applicationUrl: "https://stash.example.com",
});
const report = (value: Digest) =>
    emailProps(app, {
        title: "Your month",
        body: "Review your month",
        path: "/dashboard",
        digest: value,
    });
const metrics: WealthMetric[] = ["value", "assets", "liabilities", "super"];

describe("monthly wealth comparisons", () => {
    it("compares every captured component and preserves the sign of liabilities", () => {
        expect(metrics.map((metric) => wealthChange(digest, metric))).toEqual([
            200, 100, -50, 50,
        ]);
    });

    it.each([
        { start: 0.2, end: 0.7, change: 0.5, label: "+$1 over the month" },
        { start: 0.7, end: 0.2, change: -0.5, label: "−$1 over the month" },
    ])(
        "keeps signed changes on whole-dollar rounding boundaries: %j",
        ({ start, end, change, label }) => {
            for (const [index, metric] of metrics.entries()) {
                const value = {
                    ...digest,
                    opening: { ...opening, [metric]: start },
                    closing: { ...closing, [metric]: end },
                };
                expect(wealthChange(value, metric)).toBe(change);
                expect(
                    report(value).digest?.wealthSummary?.[index].change,
                ).toBe(label);
            }
        },
    );

    it.each([
        { opening: null },
        { closing: null },
        { opening: { ...opening, date: "2026-09-01" } },
        { closing: { ...closing, date: "2026-09-29" } },
        { closing: { ...closing, date: "2026-10-01" } },
        { opening: { ...opening, incomplete: true } },
        { closing: { ...closing, incomplete: true } },
        { opening: { ...opening, excludedCurrencies: ["USD"] } },
        { closing: { ...closing, excludedCurrencies: ["NZD"] } },
    ])("withholds every delta when a boundary is unsuitable: %j", (bounds) => {
        for (const metric of metrics)
            expect(wealthChange({ ...digest, ...bounds }, metric)).toBeNull();
    });

    it("accepts legacy queued reports without inventing missing component totals", () => {
        const legacy = digestSchema.parse({
            ...digest,
            opening: {
                ...opening,
                assets: undefined,
                liabilities: undefined,
                super: undefined,
            },
            closing: {
                ...closing,
                assets: undefined,
                liabilities: undefined,
                super: undefined,
            },
        });
        expect(wealthChange(legacy)).toBe(200);
        for (const metric of metrics.slice(1))
            expect(wealthChange(legacy, metric)).toBeNull();
        expect(report(legacy).digest?.wealthSummary?.slice(1)).toEqual([
            { name: "Assets", amount: "Not available", change: null },
            { name: "Liabilities", amount: "Not available", change: null },
            { name: "Superannuation", amount: "Not available", change: null },
        ]);
    });

    it("shows a captured zero total but no component delta without the opening value", () => {
        const value = {
            ...digest,
            opening: { ...opening, liabilities: undefined },
            closing: { ...closing, liabilities: 0 },
        };
        expect(wealthChange(value, "liabilities")).toBeNull();
        expect(report(value).digest?.wealthSummary?.[2]).toEqual({
            name: "Liabilities",
            amount: "$0",
            change: null,
        });
    });

    it("uses leap-day boundaries for March comparisons", () => {
        expect(
            wealthChange(
                {
                    ...digest,
                    month: "2024-03-01",
                    end: "2024-03-31",
                    opening: { ...opening, date: "2024-02-29" },
                    closing: { ...closing, date: "2024-03-31" },
                },
                "super",
            ),
        ).toBe(50);
    });
});

describe("monthly report email", () => {
    it("renders all four totals and monthly changes in HTML and plain text", async () => {
        const props = report(digest);
        expect(props.digest?.wealthSummary).toEqual([
            {
                name: "Net worth",
                amount: "$900",
                change: "+$200 over the month",
            },
            {
                name: "Assets",
                amount: "$1,100",
                change: "+$100 over the month",
            },
            {
                name: "Liabilities",
                amount: "$450",
                change: "−$50 over the month",
            },
            {
                name: "Superannuation",
                amount: "$250",
                change: "+$50 over the month",
            },
        ]);
        const { html, text } = await renderNotification(props);
        for (const item of props.digest?.wealthSummary ?? []) {
            expect(html).toContain(item.name);
            expect(text).toContain(item.name);
            expect(text).toContain(item.amount);
            expect(text).toContain(item.change);
        }
        expect(text).toContain("Snapshot at 2026-09-30");
        expect(text).toContain("Assets exclude superannuation");
        expect(html).toContain(
            "https://stash.example.com/settings/notifications",
        );
    });

    it("explains automatic history when a month has no capture", async () => {
        const props = report({ ...digest, opening: null, closing: null });
        const { text } = await renderNotification(props);
        expect(text).toContain(
            "history builds automatically from daily snapshots",
        );
        expect(text).toContain("both month ends");
        expect(text).not.toContain("Record dated snapshots");
        expect(
            props.digest?.wealthSummary?.every((row) => row.change === null),
        ).toBe(true);
    });

    it("labels partial totals and does not render component changes", async () => {
        const props = report({
            ...digest,
            closing: { ...closing, incomplete: true },
        });
        const { text } = await renderNotification(props);
        expect(text).toContain("Partial snapshot at 2026-09-30");
        expect(text).not.toContain("+$200");
        expect(text).not.toContain("−$50");
        expect(
            props.digest?.wealthSummary?.every((row) => row.change === null),
        ).toBe(true);
    });
});

function snapshotQuery(value: typeof opening | null) {
    return (
        value && {
            ...value,
            assets: String(value.assets),
            super: String(value.super),
            liabilities: String(value.liabilities),
            excluded_currencies: value.excludedCurrencies,
        }
    );
}

describe("monthly report capture source", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-10-14T02:00:00Z"));
        mocks.spending.mockResolvedValue([]);
        mocks.accountCount.mockResolvedValue(1);
    });
    afterEach(() => vi.useRealTimers());

    it("preserves investment aggregate precision beyond eight decimal places", async () => {
        mocks.queryOne
            .mockReturnValueOnce(snapshotQuery(null))
            .mockReturnValueOnce(
                snapshotQuery({
                    ...closing,
                    assets: 0.1234567890123456,
                    super: 0.2,
                    liabilities: 0.1,
                }),
            );

        const result = await buildDigest("owner", "2026-09-01");

        expect(result.closing?.value).toBe(0.2234567890123456);
        expect(result.closing?.assets).toBe(0.1234567890123456);
    });

    it("retains the half-cent boundary when deriving captured net worth", async () => {
        mocks.queryOne
            .mockReturnValueOnce(snapshotQuery(null))
            .mockReturnValueOnce(
                snapshotQuery({
                    ...closing,
                    assets: 7379.005,
                    super: 0,
                    liabilities: 0,
                }),
            );

        const result = await buildDigest("owner", "2026-09-01");

        expect(result.closing?.value).toBe(7379.005);
        expect(
            new Intl.NumberFormat("en-AU", {
                style: "currency",
                currency: "AUD",
            }).format(result.closing?.value ?? 0),
        ).toBe("$7,379.01");
    });

    it("keeps captured component totals and scopes daily boundary reads to the owner and AUD", async () => {
        const first = snapshotQuery(opening);
        const last = snapshotQuery(closing);
        mocks.queryOne.mockReturnValueOnce(first).mockReturnValueOnce(last);

        const result = await buildDigest("owner", "2026-09-01");

        expect(result.opening).toEqual(opening);
        expect(result.closing).toEqual(closing);
        const queries = mocks.queryOne.mock.calls.map(([, statement]) =>
            new PgDialect().sqlToQuery(statement),
        );
        for (const query of queries) {
            expect(query.sql).toContain('"user"=$1');
            expect(query.sql).toContain("currency='AUD'");
            expect(query.params[0]).toBe("owner");
        }
        expect(queries[0].params).toEqual(["owner", "2026-08-31"]);
        expect(queries[1].params).toEqual([
            "owner",
            "2026-09-01",
            "2026-09-30",
        ]);
    });

    it("retains the actual earlier capture date when month-end history is missing", async () => {
        mocks.queryOne
            .mockReturnValueOnce(snapshotQuery(opening))
            .mockReturnValueOnce(
                snapshotQuery({ ...closing, date: "2026-09-29" }),
            );

        const result = await buildDigest("owner", "2026-09-01");

        expect(result.closing?.date).toBe("2026-09-29");
        expect(wealthChange(result, "assets")).toBeNull();
        expect(report(result).digest?.wealthCaption).toContain("2026-09-29");
    });
});
