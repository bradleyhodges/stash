import type { RecordLink } from "@repo/shared/records/links";
import { z } from "zod";
import { fromMinorUnits } from "../money";
import {
    filterInstant,
    selectionFields,
    transactionDate,
    validFilterRange,
} from "./filters";

export const MAX_CASH_FLOW_DAYS = 366;
const MILLISECONDS_PER_DAY = 86_400_000;
const PERTH_OFFSET_MS = 8 * 3_600_000;

const INFLOW_SOURCE_LABELS: Record<FlowEntry["source"], string> = {
    employment: "Employment",
    rental: "Rental income",
    other: "Other credits",
};

export const cashFlowFilters = z
    .strictObject({
        from: transactionDate,
        to: transactionDate,
        ...selectionFields,
    })
    .refine(
        (q) =>
            validFilterRange(q) &&
            filterInstant(q.to, true) - filterInstant(q.from) <=
                MAX_CASH_FLOW_DAYS * MILLISECONDS_PER_DAY,
        `Choose a period of up to ${MAX_CASH_FLOW_DAYS} days`,
    );

export type CashFlowFilters = z.infer<typeof cashFlowFilters>;

export interface FlowEntry {
    links?: { account: RecordLink | null; source: RecordLink | null };
    date: string;
    /** Integer minor units (cents for AUD/NZD/USD) in the selected reporting currency. */
    cents: number;
    category: string;
    source: "employment" | "rental" | "other";
}

export interface FlowAmount {
    links?: { accounts: RecordLink[]; sources: RecordLink[] };
    name: string;
    amount: number;
    count: number;
}

export interface FlowPoint {
    date: string;
    end: string;
    inflow: number;
    outflow: number;
    net: number;
}

export interface CashFlow {
    from: string;
    to: string;
    currency: string;
    inflow: number;
    outflow: number;
    net: number;
    count: number;
    sources: FlowAmount[];
    categories: FlowAmount[];
    points: FlowPoint[];
    interval: "day" | "week" | "month";
    coverage: {
        transfers: number;
        ignored: number;
        unavailable: number;
        excludedCurrencies: string[];
        excludedCurrencyCount: number;
        latestObservation: string | null;
    };
}

export const addFlowDays = (day: string, days: number): string =>
    new Date(Date.parse(`${day}T00:00:00Z`) + days * MILLISECONDS_PER_DAY)
        .toISOString()
        .slice(0, 10);

/** Report dates use the same Perth calendar as income receipt matching. */
export const currentFlowMonth = (
    now: Date = new Date(),
): { from: string; to: string } => {
    const to = new Date(now.getTime() + PERTH_OFFSET_MS)
        .toISOString()
        .slice(0, 10);

    return { from: `${to.slice(0, 7)}-01`, to };
};

/** Returns the calendar start of the reporting bucket containing the date. */
export const flowBucket = (
    day: string,
    interval: CashFlow["interval"],
): string => {
    if (interval === "month") return `${day.slice(0, 7)}-01`;

    // Offset the Sunday-based UTC weekday so weeks start on Monday
    if (interval === "week")
        return addFlowDays(
            day,
            -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7),
        );

    return day;
};

/** Advances from a bucket boundary by one reporting interval. */
const nextBucket = (day: string, interval: CashFlow["interval"]): string => {
    if (interval !== "month")
        return addFlowDays(day, interval === "week" ? 7 : 1);

    const next = new Date(`${day}T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);

    return next.toISOString().slice(0, 10);
};

/** Aggregate preselected same-currency entries over the full period, independently of table pagination. */
export const aggregateCashFlow = (
    entries: FlowEntry[],
    q: CashFlowFilters,
    coverage: CashFlow["coverage"],
    currency: string = "AUD",
): CashFlow => {
    // Widen the bucket interval for longer reports so the time series stays readable
    const days =
        (Date.parse(q.to) - Date.parse(q.from)) / MILLISECONDS_PER_DAY + 1;
    const interval = days <= 45 ? "day" : days <= 180 ? "week" : "month";
    const buckets = new Map<
        string,
        { date: string; end: string; inflow: bigint; outflow: bigint }
    >();

    // Include zero-activity buckets so the series covers the full selected period
    for (
        let day = flowBucket(q.from, interval);
        day <= q.to;
        day = nextBucket(day, interval)
    ) {
        const end = addFlowDays(nextBucket(day, interval), -1);
        buckets.set(day, {
            // biome-ignore-start lint/complexity/useMathMinMax: ISO calendar dates compare lexically; numeric coercion produces NaN.
            date: day < q.from ? q.from : day,
            end: end > q.to ? q.to : end,
            // biome-ignore-end lint/complexity/useMathMinMax: End date comparisons.
            inflow: 0n,
            outflow: 0n,
        });
    }

    interface Group {
        cents: bigint;
        count: number;
        accounts: Map<string, RecordLink>;
        sources: Map<string, RecordLink>;
    }
    const sources = new Map<string, Group>();
    const categories = new Map<string, Group>();
    let inflow = 0n;
    let outflow = 0n;
    let count = 0;

    for (const row of entries) {
        if (
            row.date < q.from ||
            row.date > q.to ||
            !Number.isSafeInteger(row.cents) ||
            row.cents === 0
        )
            continue;
        const bucket = buckets.get(flowBucket(row.date, interval));
        if (!bucket) continue;

        // Accumulate exact minor units and attach each related record once per group
        count++;
        const incoming = row.cents > 0;
        const amount = BigInt(Math.abs(row.cents));
        const map = incoming ? sources : categories;
        const key = incoming
            ? INFLOW_SOURCE_LABELS[row.source]
            : row.category || "Uncategorised";
        const group = map.get(key) ?? {
            cents: 0n,
            count: 0,
            accounts: new Map<string, RecordLink>(),
            sources: new Map<string, RecordLink>(),
        };
        if (row.links?.account)
            group.accounts.set(row.links.account.id, row.links.account);
        if (row.links?.source)
            group.sources.set(
                `${row.links.source.type}:${row.links.source.id}`,
                row.links.source,
            );

        group.cents += amount;
        group.count++;
        map.set(key, group);
        if (incoming) {
            inflow += amount;
            bucket.inflow += amount;
        } else {
            outflow += amount;
            bucket.outflow += amount;
        }
    }

    /** Converts only totals that can still be represented as safe numeric minor units. */
    const major = (cents: bigint): number => {
        if (
            cents > BigInt(Number.MAX_SAFE_INTEGER) ||
            cents < BigInt(Number.MIN_SAFE_INTEGER)
        )
            throw new Error("cash_flow_total_out_of_range");

        const amount = fromMinorUnits(Number(cents), currency);
        if (amount === null) throw new Error("cash_flow_currency_unavailable");

        return amount;
    };

    /** Projects exact group totals and their deduplicated record references. */
    const groups = (map: typeof sources): FlowAmount[] =>
        [...map]
            .map(([name, value]) => ({
                name,
                amount: major(value.cents),
                count: value.count,
                links: {
                    accounts: [...value.accounts.values()],
                    sources: [...value.sources.values()],
                },
            }))
            .sort(
                (a, b) => b.amount - a.amount || a.name.localeCompare(b.name),
            );

    return {
        from: q.from,
        to: q.to,
        currency,
        inflow: major(inflow),
        outflow: major(outflow),
        net: major(inflow - outflow),
        count,
        sources: groups(sources),
        categories: groups(categories),
        points: [...buckets.values()].map((p) => ({
            date: p.date,
            end: p.end,
            inflow: major(p.inflow),
            outflow: major(p.outflow),
            net: major(p.inflow - p.outflow),
        })),
        interval,
        coverage,
    };
};

/** Preserve all spending while limiting the number of slices and flow destinations. */
export const leadingCategories = (
    categories: FlowAmount[],
    limit: number = 5,
): FlowAmount[] => {
    if (categories.length <= limit + 1) return categories;

    const rest = categories.slice(limit);

    return [
        ...categories.slice(0, limit),
        {
            name: "Remaining categories",
            amount:
                rest.reduce(
                    (sum, row) => sum + Math.round(row.amount * 100),
                    0,
                ) / 100,
            count: rest.reduce((sum, row) => sum + row.count, 0),
        },
    ];
};

export interface FlowNode {
    name: string;
    amount: number;
    kind: "source" | "centre" | "expense" | "surplus" | "shortfall";
}

type FlowLink = { source: number; target: number; value: number };

type CashFlowDiagram = { nodes: FlowNode[]; links: FlowLink[] };

/** A shortfall/surplus balances the diagram without inventing its funding or destination. */
export const cashFlowDiagram = (flow: CashFlow): CashFlowDiagram => {
    if (!flow.inflow && !flow.outflow) return { nodes: [], links: [] };

    const nodes: FlowNode[] = [
        {
            name: "Bank cash flow",
            amount: Math.max(flow.inflow, flow.outflow),
            kind: "centre",
        },
    ];
    const links: FlowLink[] = [];

    /** Links each source or destination to the central cash-flow node at index zero. */
    const add = (node: FlowNode, incoming: boolean): void => {
        const index = nodes.push(node) - 1;
        links.push({
            source: incoming ? index : 0,
            target: incoming ? 0 : index,
            value: node.amount,
        });
    };

    for (const row of flow.sources) add({ ...row, kind: "source" }, true);
    if (flow.net < 0)
        add(
            {
                name: "Cash-flow shortfall",
                amount: -flow.net,
                kind: "shortfall",
            },
            true,
        );

    for (const row of leadingCategories(flow.categories))
        add({ ...row, kind: "expense" }, false);
    if (flow.net > 0)
        add(
            { name: "Cash-flow surplus", amount: flow.net, kind: "surplus" },
            false,
        );

    return { nodes, links };
};
