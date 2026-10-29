import { Separator } from "@repo/design-system/components/separator";
import { renderToString } from "react-dom/server";

import { dateLabel, money } from "./format";
import type {
    LoanPerformance,
    PerformancePoint,
} from "./liability-performance";

const lightColours = ["#047857", "#0369a1", "#a16207", "#be123c"];
const darkColours = ["#34d399", "#38bdf8", "#fbbf24", "#fb7185"];
export function loanChartColour(id: string, dark: boolean) {
    let hash = 0;
    for (const character of id)
        hash = (hash * 31 + character.charCodeAt(0)) >>> 0;

    return (dark ? darkColours : lightColours)[hash % lightColours.length];
}

const escapeHtml = (value: string) =>
    value.replace(
        /[&<>"']/g,
        (character) =>
            ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
            })[character] ?? character,
    );
const object = (value: unknown): Record<string, unknown> =>
    value !== null && typeof value === "object"
        ? (value as Record<string, unknown>)
        : {};
const sourceLabels: Record<PerformancePoint["source"], string> = {
    original: "Original balance",
    observed: "Recorded balance",
    payment: "Recorded payment",
    inferred: "Estimated history",
    carried: "Latest known balance",
    projected: "Projected balance",
};
export const compactAmount = (value: number) =>
    liabilityAmountFormatter.format(value);

/** A time axis preserves real spacing when observations fall between monthly anniversaries. */
export function progressChartOptions(
    loans: LoanPerformance[],
    asOf: string,
    dark: boolean,
) {
    const boundary = `${Number(asOf.slice(0, 4)) - 1}-12-31`;
    const previewEnd = `${Number(asOf.slice(0, 4)) + 1}${asOf.slice(4)}`;
    const currency = loans[0]?.currency ?? "AUD";
    const axisColour = dark ? "#a3a3a3" : "#737373";
    const series = loans.flatMap((loan) => {
        const colour = loanChartColour(loan.id, dark);
        const history = loan.history.filter((point) => point.date <= boundary);
        const outlook = [
            ...loan.history.filter((point) => point.date >= boundary),
            ...loan.forecast.filter(
                (point, index) =>
                    (point.date > asOf || (index > 0 && point.date === asOf)) &&
                    (loan.status === "projected" || point.date <= previewEnd),
            ),
        ];

        return [history, outlook].map((points, index) => ({
            id: `${loan.id}-${index}`,
            name: loan.name,
            type: "line",
            smooth: false,
            connectNulls: false,
            showSymbol: points.length === 1,
            symbol: "circle",
            symbolSize: 5,
            data: points.map((point) => ({
                value: [point.date, point.balance] as [string, number],
                loanId: loan.id,
                source: point.source,
                interestRate: point.interestRate,
            })),
            lineStyle: {
                color: colour,
                width: 1.7,
                type: index ? "dashed" : "solid",
            },
            itemStyle: { color: colour },
            areaStyle: {
                color: {
                    type: "linear",
                    x: 0,
                    y: 0,
                    x2: 0,
                    y2: 1,
                    colorStops: [
                        { offset: 0, color: `${colour}${index ? "18" : "35"}` },
                        { offset: 1, color: `${colour}00` },
                    ],
                },
            },
            emphasis: { focus: "series" },
            z: 3,
            animation: false,
        }));
    });
    const bands = loans.flatMap((loan) => {
        if (!loan.scenarios) return [];
        const colour = loanChartColour(loan.id, dark);
        const finite =
            loan.scenarios.higher.payoffDate !== null &&
            loan.payoffDate !== null;
        const points = loan.forecastRange.filter(
            (point) => finite || point.date <= previewEnd,
        );

        // Identical date indices are required for stacking on a time axis.
        return [0, 1].map((index) => ({
            id: `${loan.id}-range-${index}`,
            name: loan.name,
            type: "line",
            stack: `${loan.id}-range`,
            stackStrategy: "all",
            smooth: false,
            showSymbol: false,
            symbol: "none",
            silent: true,
            animation: false,
            z: 1,
            data: points.map((point) => ({
                value: [
                    point.date,
                    index ? point.upper - point.lower : point.lower,
                ] as [string, number],
                loanId: loan.id,
                source: "projected" as const,
                scenarioBand: true,
                lower: point.lower,
                upper: point.upper,
            })),
            lineStyle: { color: colour, width: 0, type: "solid" },
            itemStyle: { color: colour },
            areaStyle: {
                color: {
                    type: "linear",
                    x: 0,
                    y: 0,
                    x2: 0,
                    y2: 1,
                    colorStops: [
                        { offset: 0, color: `${colour}${index ? "30" : "00"}` },
                        { offset: 1, color: `${colour}${index ? "10" : "00"}` },
                    ],
                },
            },
            emphasis: { disabled: true },
        }));
    });
    const ranges = new Map(
        loans.map((loan) => [
            loan.id,
            new Map(loan.forecastRange.map((point) => [point.date, point])),
        ]),
    );

    return {
        animation: false,
        grid: { left: 4, right: 12, top: 12, bottom: 4, containLabel: true },
        xAxis: {
            type: "time",
            splitNumber: 4,
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
                color: axisColour,
                hideOverlap: true,
                formatter: "{yyyy}",
                fontSize: 10,
            },
            splitLine: { show: false },
        },
        yAxis: {
            type: "value",
            min: 0,
            splitNumber: 3,
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
                color: axisColour,
                formatter: compactAmount,
                fontSize: 10,
            },
            splitLine: {
                show: true,
                lineStyle: { color: dark ? "#ffffff12" : "#0000000c" },
            },
        },
        tooltip: {
            trigger: "axis",
            confine: true,
            backgroundColor: dark ? "#171717" : "#ffffff",
            borderColor: dark ? "#404040" : "#e5e5e5",
            padding: 10,
            textStyle: { color: dark ? "#fafafa" : "#171717", fontSize: 12 },
            formatter: (params: unknown) => {
                const entries = (Array.isArray(params) ? params : [params]).map(
                    object,
                );
                const rows: string[] = [];
                let date = "";
                const seen = new Set<string>();
                for (const entry of entries) {
                    const point = object(entry.data),
                        value = point.value;
                    if (point.scenarioBand) continue;
                    if (
                        !Array.isArray(value) ||
                        typeof value[0] !== "string" ||
                        typeof value[1] !== "number"
                    )
                        continue;
                    date = value[0];
                    const name = String(entry.seriesName ?? "Loan");
                    const key = `${point.loanId}:${value[0]}:${value[1]}`;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    const label =
                        sourceLabels[
                            point.source as PerformancePoint["source"]
                        ] ?? "Balance";
                    const colour = loanChartColour(
                        typeof point.loanId === "string" ? point.loanId : "",
                        dark,
                    );
                    const range =
                        typeof point.loanId === "string"
                            ? ranges.get(point.loanId)?.get(value[0])
                            : undefined;
                    rows.push(
                        `<div style="margin-top:6px"><strong><span style="display:inline-block;width:12px;height:2px;margin-right:6px;vertical-align:middle;background:${colour}"></span>${escapeHtml(name)}</strong><br/>${label}: ${escapeHtml(money(value[1], currency))}${range && value[0] > asOf ? `<br/>Historical rate cases: ${escapeHtml(money(range.lower, currency))} – ${escapeHtml(money(range.upper, currency))}` : ""}</div>`,
                    );
                }
                // The higher-rate case can continue after baseline payoff.
                for (const entry of entries) {
                    const point = object(entry.data),
                        value = point.value;
                    if (
                        !point.scenarioBand ||
                        !Array.isArray(value) ||
                        typeof value[0] !== "string" ||
                        typeof point.lower !== "number" ||
                        typeof point.upper !== "number"
                    )
                        continue;
                    if (
                        [...seen].some((key) =>
                            key.startsWith(`${point.loanId}:${value[0]}:`),
                        )
                    )
                        continue;
                    seen.add(`${point.loanId}:${value[0]}:range`);
                    date = value[0];
                    rows.push(
                        `<div style="margin-top:6px"><strong>${escapeHtml(String(entry.seriesName ?? "Loan"))}</strong><br/>Historical rate cases: ${escapeHtml(money(point.lower, currency))} – ${escapeHtml(money(point.upper, currency))}</div>`,
                    );
                }

                return `<div style="max-width:300px;white-space:normal"><strong>${escapeHtml(dateLabel(date))}</strong>${rows.join("")}</div>`;
            },
        },
        series: [...series, ...bands],
    };
}

export function balanceChartTooltip(loans: LoanPerformance[]) {
    return (params: unknown) => {
        const entry = object(Array.isArray(params) ? params[0] : params);
        const index =
            typeof entry.dataIndex === "number" ? entry.dataIndex : -1;
        const loan = loans[index];
        if (!loan) return "";
        const segments = loanBalanceSegments(loan);

        const Component = () => {
            return (
                <div className="flex max-w-97.5 flex-col gap-1 whitespace-normal">
                    <p className="-m-2 mb-0 truncate rounded-sm bg-kumo-tint px-2.5 py-2 leading-none font-bold">
                        {loan.name}
                    </p>

                    <div className="flex flex-row justify-between gap-4">
                        <span>Original balance:</span>

                        <span>
                            {money(loan.originalBalance, loan.currency)}
                        </span>
                    </div>

                    <Separator />

                    <div className="flex flex-row justify-between gap-4">
                        <span>
                            <span
                                className="me-1 inline-block size-2 rounded-xs bg-green-500 dark:bg-emerald-400"
                                aria-hidden="true"
                            />
                            Paid down:
                        </span>

                        <span>{money(segments.paidDown, loan.currency)}</span>
                    </div>

                    <div className="flex flex-row justify-between gap-4">
                        <span>
                            <span
                                className="me-1 inline-block size-2 rounded-xs bg-cyan-500 dark:bg-cyan-400"
                                aria-hidden="true"
                            />
                            Remaining:
                        </span>

                        <span>{money(loan.currentBalance, loan.currency)}</span>
                    </div>

                    <div className="flex flex-row justify-between gap-4">
                        <span>
                            <span
                                className="me-1 inline-block size-2 rounded-xs text-cyan-300 dark:text-cyan-200"
                                style={{
                                    backgroundImage:
                                        "repeating-linear-gradient(135deg, currentColor 0 1px, transparent 1px 3px)",
                                }}
                                aria-hidden="true"
                            />
                            Est. interest &amp; fees:
                        </span>

                        <span>
                            {money(segments.interestAndFees, loan.currency)}
                        </span>
                    </div>
                </div>
            );
        };

        return renderToString(<Component />);
        // return `<div style="max-width:300px;white-space:normal"><strong>${escapeHtml(loan.name)}</strong><br/>Original: ${escapeHtml(money(loan.originalBalance, loan.currency))}<br/>Paid down: ${escapeHtml(money(segments.paidDown, loan.currency))}<br/>Remaining: ${escapeHtml(money(loan.currentBalance, loan.currency))}<br/>Est. interest and fees: ${escapeHtml(money(segments.interestAndFees, loan.currency))}<br/>Estimated lifetime payments: ${escapeHtml(money(loan.estimatedLifetimePayments, loan.currency))}</div>`;
    };
}

/** Stack disjoint portions so the top equals lifetime payments rather than adding comparison totals. */
export function loanBalanceSegments(loan: LoanPerformance) {
    const principal = Math.max(loan.originalBalance, loan.currentBalance ?? 0);

    return {
        loan: loan.name,
        currentBalance: loan.currentBalance,
        paidDown:
            loan.currentBalance === null
                ? null
                : Math.max(0, loan.originalBalance - loan.currentBalance),
        interestAndFees:
            loan.estimatedLifetimePayments === null
                ? null
                : Math.max(0, loan.estimatedLifetimePayments - principal),
    };
}

const liabilityAmountFormatter = new Intl.NumberFormat("en-AU", {
    notation: "compact",
    maximumFractionDigits: 1,
});
