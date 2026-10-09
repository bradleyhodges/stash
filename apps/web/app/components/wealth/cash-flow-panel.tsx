"use client";

import {
    addFlowDays,
    type CashFlow,
    type CashFlowFilters,
    cashFlowFilters,
    currentFlowMonth,
    leadingCategories,
} from "@repo/database/transactions/cash-flow";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useCashFlow } from "@/lib/transactions/client";
import { spendingColours } from "@/lib/transactions/insight-colours";
import { dateLabel, money } from "@/lib/wealth/format";
import styles from "./cash-flow.module.css";
import { SelectField } from "./form";
import { EmptyState, LoadState, Section, TextLink } from "./workspace";

const PlotLoading = () => (
    <div
        className="flex h-64 items-center justify-center text-kumo-subtle text-sm"
        role="status"
    >
        Preparing chart…
    </div>
);
const CashFlowTrend = dynamic(
    () => import("./cash-flow-plots").then((m) => m.CashFlowTrend),
    { loading: PlotLoading, ssr: false },
);
const SpendingRing = dynamic(
    () => import("./cash-flow-plots").then((m) => m.SpendingRing),
    { loading: () => <div className="mx-auto h-48 w-48" />, ssr: false },
);
const MoneySankey = dynamic(
    () => import("./cash-flow-plots").then((m) => m.MoneySankey),
    {
        loading: () => (
            <div className="hidden h-90 md:block">
                <PlotLoading />
            </div>
        ),
        ssr: false,
    },
);

const basis =
    "Posted AUD bank transactions in the selected period, using Perth calendar dates. Transfers and receipts marked Ignore are excluded. Stripe receipts are shown in Income separately, so they are not counted again alongside bank payouts. Other credits can include refunds, borrowing and unmatched income. A surplus is money in less money out, not an investment return or a measured change in your balances.";

function FlowLoadState({
    error,
    retry,
}: {
    error: Error | null;
    retry: () => void;
}) {
    if (error) return <LoadState error={error} retry={retry} />;
    return (
        <div
            role="status"
            aria-label="Loading cash flow"
            className="min-h-[440px] space-y-6"
        >
            <div
                aria-hidden="true"
                className="grid grid-cols-3 gap-6 border-kumo-line border-b pb-6"
            >
                {[1, 2, 3].map((key) => (
                    <div key={key} className="space-y-3">
                        <div className="h-3 w-16 rounded bg-kumo-tint" />
                        <div className="h-7 w-24 max-w-full rounded bg-kumo-tint" />
                    </div>
                ))}
            </div>
            <div className="flex h-64 items-center justify-center rounded-xl bg-kumo-tint/30 text-kumo-subtle text-sm">
                Loading cash flow…
            </div>
        </div>
    );
}

function FlowTotals({ flow }: { flow: CashFlow }) {
    return (
        <dl className="grid grid-cols-1 gap-4 border-kumo-line border-b pb-5 sm:grid-cols-3 sm:gap-6">
            {[
                {
                    label: "Money in",
                    value: flow.inflow,
                    colour: "text-emerald-700 dark:text-emerald-400",
                    detail: "Matched income + other credits",
                },
                {
                    label: "Money out",
                    value: flow.outflow,
                    colour: "text-foreground",
                    detail: "Spending · transfers excluded",
                },
                {
                    label:
                        flow.net < 0
                            ? "Cash-flow shortfall"
                            : "Cash-flow surplus",
                    value: Math.abs(flow.net),
                    colour:
                        flow.net < 0
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-primary",
                    detail:
                        flow.net < 0
                            ? "Outgoings exceeded incoming funds"
                            : "Incoming funds less outgoings",
                },
            ].map((item) => (
                <div key={item.label}>
                    <dt className="text-kumo-subtle text-xs">{item.label}</dt>
                    <dd
                        className={`mt-1 font-semibold text-2xl tabular-nums tracking-tight ${item.colour}`}
                    >
                        {money(item.value)}
                    </dd>
                    <dd className="mt-1 text-kumo-subtle text-xs">
                        {item.detail}
                    </dd>
                </div>
            ))}
        </dl>
    );
}
function FlowCoverage({ flow }: { flow: CashFlow }) {
    const coverage = flow.coverage;
    const other = flow.sources.find((s) => s.name === "Other credits");
    return (
        <div className="space-y-2 border-kumo-line border-t pt-4 text-kumo-subtle text-xs leading-5">
            <p>
                {flow.count.toLocaleString()} included transactions ·{" "}
                {dateLabel(flow.from)}–{dateLabel(flow.to)} · AUD · Perth dates.{" "}
                {coverage.latestObservation
                    ? `Latest included-period bank observation ${dateLabel(coverage.latestObservation)}.`
                    : "No bank observations in this period."}{" "}
                Charts reflect saved records; gaps in bank-feed coverage may not
                be apparent.
            </p>
            {(coverage.transfers > 0 ||
                coverage.ignored > 0 ||
                coverage.unavailable > 0 ||
                coverage.excludedCurrencyCount > 0) && (
                <p>
                    Excluded:{" "}
                    {[
                        coverage.transfers
                            ? `${coverage.transfers} transfers`
                            : "",
                        coverage.ignored
                            ? `${coverage.ignored} ignored receipts`
                            : "",
                        coverage.unavailable
                            ? `${coverage.unavailable} unavailable amounts`
                            : "",
                        coverage.excludedCurrencyCount
                            ? `${coverage.excludedCurrencyCount} transactions in ${coverage.excludedCurrencies.join(", ")}`
                            : "",
                    ]
                        .filter(Boolean)
                        .join(" · ")}
                    .
                </p>
            )}
            {other && (
                <p>
                    {other.count} other credits ({money(other.amount)}) are not
                    attributed to employment or rent.{" "}
                    <TextLink href="/income">Review income matching</TextLink>
                </p>
            )}
        </div>
    );
}
function FlowList({
    title,
    rows,
}: {
    title: string;
    rows: { name: string; amount: number }[];
}) {
    return (
        <div>
            <h3 className="mb-3 font-medium text-sm">{title}</h3>
            <dl className="space-y-3">
                {rows.map((row) => (
                    <div
                        key={row.name}
                        className="flex items-start justify-between gap-4 text-sm"
                    >
                        <dt className="min-w-0 text-kumo-subtle">{row.name}</dt>
                        <dd className="shrink-0 font-medium tabular-nums">
                            {money(row.amount)}
                        </dd>
                    </div>
                ))}
            </dl>
        </div>
    );
}
function FlowDetails({ flow }: { flow: CashFlow }) {
    return (
        <div className="grid gap-6 sm:grid-cols-2">
            <FlowList
                title="Where it came from"
                rows={[
                    ...flow.sources,
                    ...(flow.net < 0
                        ? [{ name: "Cash-flow shortfall", amount: -flow.net }]
                        : []),
                ]}
            />
            <FlowList
                title="Where it went"
                rows={[
                    ...flow.categories,
                    ...(flow.net > 0
                        ? [{ name: "Cash-flow surplus", amount: flow.net }]
                        : []),
                ]}
            />
        </div>
    );
}
export function OverviewCashFlow() {
    const [period, setPeriod] = useState("month");
    const current = currentFlowMonth();
    const lastEnd = addFlowDays(current.from, -1);
    const dates =
        period === "last"
            ? { from: `${lastEnd.slice(0, 7)}-01`, to: lastEnd }
            : period === "90d"
              ? { from: addFlowDays(current.to, -89), to: current.to }
              : current;
    const query = useCashFlow({ ...dates, account: "", search: "" });
    const flow = query.data;
    return (
        <Section
            title="Where your money goes"
            description="Follow the flow from income to everyday spending"
            help={basis}
            actions={
                <SelectField
                    label="Cash-flow period"
                    showLabel={false}
                    value={period}
                    onValueChange={(value) => setPeriod(value)}
                >
                    <option value="month">This month</option>
                    <option value="last">Last month</option>
                    <option value="90d">Last 90 days</option>
                </SelectField>
            }
        >
            {!flow ? (
                <FlowLoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : flow.count === 0 ? (
                <>
                    <EmptyState
                        title="No cash flow to show for this period"
                        description="Choose another period or review your bank-feed records. Transfers and non-AUD transactions do not appear in this chart."
                    />
                    <FlowCoverage flow={flow} />
                </>
            ) : (
                <div key={period} className={`${styles.loaded} space-y-5`}>
                    <FlowTotals flow={flow} />
                    <MoneySankey flow={flow} />
                    <div className="md:hidden">
                        <FlowDetails flow={flow} />
                    </div>
                    <Collapsible className="hidden rounded-lg bg-kumo-tint/40 p-3 text-sm md:block">
                        <CollapsibleTrigger className="min-h-10 w-full cursor-pointer rounded text-left font-medium focus-visible:outline-2 focus-visible:outline-primary">
                            View exact amounts
                        </CollapsibleTrigger>
                        <CollapsibleContent keepMounted>
                            <div className="pt-4">
                                <FlowDetails flow={flow} />
                            </div>
                        </CollapsibleContent>
                    </Collapsible>
                    {flow.net < 0 && (
                        <p className="text-kumo-subtle text-xs">
                            The shortfall balances this diagram. It does not
                            identify whether the difference came from existing
                            cash, borrowing or another source.
                        </p>
                    )}
                    <div className="flex justify-end">
                        <TextLink
                            href={`/transactions?from=${dates.from}&to=${dates.to}`}
                        >
                            Explore these transactions
                        </TextLink>
                    </div>
                    <FlowCoverage flow={flow} />
                </div>
            )}
        </Section>
    );
}

export function TransactionInsights({ filters }: { filters: CashFlowFilters }) {
    const query = useCashFlow(filters);
    const flow = query.data;
    const valid = cashFlowFilters.safeParse(filters).success;
    if (!valid)
        return (
            <p className="rounded-xl border border-kumo-line px-4 py-3 text-kumo-subtle text-sm">
                For cash-flow charts, apply a start and end date spanning up to
                366 days. The transaction list can still show a wider period.
            </p>
        );
    return (
        <Section
            title="Cash flow at a glance"
            description="The full applied period · independent of the table page"
            help={basis}
        >
            {!flow ? (
                <FlowLoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : !flow.count ? (
                <>
                    <EmptyState
                        title="No matching cash flow"
                        description="Try a different account, description or period. Only posted AUD activity, excluding transfers and ignored receipts, is included."
                    />
                    <FlowCoverage flow={flow} />
                </>
            ) : (
                <div
                    className={`${styles.loaded} space-y-5`}
                    key={`${filters.from}:${filters.to}:${filters.account}:${filters.search}`}
                >
                    <FlowTotals flow={flow} />
                    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
                        <div className="min-w-0">
                            <div className="mb-3 flex flex-wrap justify-between gap-3">
                                <div>
                                    <h3 className="font-medium text-sm">
                                        In and out over time
                                    </h3>
                                    <p className="mt-1 text-kumo-subtle text-xs">
                                        {flow.interval === "day"
                                            ? "Daily"
                                            : flow.interval === "week"
                                              ? "Weekly · Monday start"
                                              : "Monthly"}{" "}
                                        totals · first and last periods may be
                                        partial
                                    </p>
                                </div>
                                <div className="flex gap-3 text-xs">
                                    <span>
                                        <i className="mr-1.5 inline-block size-2 rounded-sm bg-teal-600" />
                                        In
                                    </span>
                                    <span>
                                        <i className="mr-1.5 inline-block size-2 rounded-sm bg-[#4169e1]" />
                                        Out
                                    </span>
                                </div>
                            </div>
                            <CashFlowTrend flow={flow} />
                            <Collapsible className="mt-3 text-xs">
                                <CollapsibleTrigger className="min-h-10 w-full cursor-pointer rounded text-left text-kumo-subtle focus-visible:outline-2 focus-visible:outline-primary">
                                    View period totals
                                </CollapsibleTrigger>
                                <CollapsibleContent keepMounted>
                                    <div className="mt-3 max-h-64 overflow-auto">
                                        <table className="w-full min-w-[480px] text-left tabular-nums [&_td]:px-2 [&_th]:px-2">
                                            <thead>
                                                <tr>
                                                    <th className="py-2">
                                                        Period
                                                    </th>
                                                    <th className="text-right">
                                                        In
                                                    </th>
                                                    <th className="text-right">
                                                        Out
                                                    </th>
                                                    <th className="text-right">
                                                        Net
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {flow.points.map((p) => (
                                                    <tr
                                                        key={p.date}
                                                        className="border-kumo-line border-t"
                                                    >
                                                        <td className="py-2">
                                                            {dateLabel(p.date)}
                                                            {p.end !== p.date
                                                                ? ` – ${dateLabel(p.end)}`
                                                                : ""}
                                                        </td>
                                                        <td className="text-right">
                                                            {money(p.inflow)}
                                                        </td>
                                                        <td className="text-right">
                                                            {money(p.outflow)}
                                                        </td>
                                                        <td className="text-right">
                                                            {money(p.net)}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </CollapsibleContent>
                            </Collapsible>
                        </div>
                        <div className="min-w-0">
                            <h3 className="font-medium text-sm">
                                What you spent on
                            </h3>
                            <p className="mt-1 text-kumo-subtle text-xs">
                                Largest categories · bank and reviewed labels
                            </p>
                            {flow.outflow > 0 ? (
                                <>
                                    <SpendingRing flow={flow} />
                                    <ol className="space-y-2.5">
                                        {leadingCategories(flow.categories).map(
                                            (row, i) => (
                                                <li
                                                    key={row.name}
                                                    className="flex items-center gap-2 text-xs"
                                                >
                                                    <i
                                                        className="size-2 shrink-0 rounded-full"
                                                        style={{
                                                            background:
                                                                spendingColours[
                                                                    i %
                                                                        spendingColours.length
                                                                ],
                                                        }}
                                                    />
                                                    <span
                                                        className="min-w-0 flex-1 truncate"
                                                        title={row.name}
                                                    >
                                                        {row.name}
                                                    </span>
                                                    <span className="shrink-0 font-medium tabular-nums">
                                                        {money(row.amount)}
                                                    </span>
                                                    <span className="w-10 shrink-0 text-right text-kumo-subtle tabular-nums">
                                                        {(row.amount /
                                                            flow.outflow) *
                                                            100 <
                                                        1
                                                            ? "<1"
                                                            : Math.round(
                                                                  (row.amount /
                                                                      flow.outflow) *
                                                                      100,
                                                              )}
                                                        %
                                                    </span>
                                                </li>
                                            ),
                                        )}
                                    </ol>
                                    {flow.categories.length > 6 && (
                                        <Collapsible className="mt-4 text-xs">
                                            <CollapsibleTrigger className="min-h-10 w-full cursor-pointer rounded text-left text-kumo-subtle focus-visible:outline-2 focus-visible:outline-primary">
                                                View all{" "}
                                                {flow.categories.length}{" "}
                                                categories
                                            </CollapsibleTrigger>
                                            <CollapsibleContent keepMounted>
                                                <div className="pt-4">
                                                    <FlowList
                                                        title="Spending by category"
                                                        rows={flow.categories}
                                                    />
                                                </div>
                                            </CollapsibleContent>
                                        </Collapsible>
                                    )}
                                </>
                            ) : (
                                <p className="py-16 text-center text-kumo-subtle text-sm">
                                    No spending in this selection.
                                </p>
                            )}
                        </div>
                    </div>
                    <FlowCoverage flow={flow} />
                </div>
            )}
        </Section>
    );
}
