import { Button } from "@repo/design-system/components/button";
import { Separator } from "@repo/design-system/components/separator";
import { cn } from "@repo/design-system/lib/utils";
import { IconArrowRight, IconArrowUpRight } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactElement } from "react";
import { Loading } from "@/app/components/loading";
import { money } from "@/lib/wealth/format";
import {
    type CategoryRow,
    monthName,
    monthSpan,
    type OverviewPeriods,
    type SpendingPace,
    transactionsHref,
} from "@/lib/wealth/overview";
import { EmptyState } from "../shared/empty-state";
import { InfoPopover } from "../shared/info-popover";
import { PacePlot } from "./charts";
import { PanelError } from "./panel-state";

/**
 * This month's spending: its pace against last month and each category against a typical month.
 *
 * @param props.periods - The comparison windows.
 * @param props.currency - The reporting currency.
 * @param props.pace - The cumulative comparison, when both months have loaded.
 * @param props.spent - Spending this month to date.
 * @param props.categories - Category comparisons.
 * @param props.loading - Whether this month's activity is still loading.
 * @param props.error - A failure loading this month's activity.
 * @param props.retry - Retries the failed requests.
 * @param props.retrying - Whether a retry is in flight.
 */
export const SpendingPanel = ({
    periods,
    currency,
    pace,
    spent,
    categories,
    loading,
    error,
    retry,
    retrying,
}: SpendingPanelProps): ReactElement => {
    // Choose the body for the loading, failed, empty and ready states.
    const body = loading ? (
        <Loading label="Loading this month's spending">
            <div className="grid gap-1 rounded-2xl bg-accent p-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                <div className="space-y-5 p-5">
                    <p className="text-xl font-semibold">$1,234 spent</p>

                    <div skullet-block="" className="h-52 rounded-xl" />
                </div>

                <div className="space-y-5 rounded-xl bg-kumo-base p-5">
                    <p className="text-lg font-bold">By category</p>

                    {["Groceries", "Transport", "Bills", "Shopping"].map(
                        (name) => (
                            <div key={name} className="space-y-2 text-sm">
                                <p>{name}</p>

                                <div
                                    skullet-block=""
                                    className="h-2 rounded-full"
                                />
                            </div>
                        ),
                    )}
                </div>
            </div>
        </Loading>
    ) : error ? (
        <PanelError
            message="This month's bank activity could not be loaded. Saved balances above are unaffected."
            retry={retry}
            retrying={retrying}
        />
    ) : !categories.length ? (
        <EmptyState
            className="rounded-lg"
            title="No spending recorded yet"
            description={`Posted ${currency} spending from your connected accounts appears here, compared with last month and a typical month. Transfers between your own accounts are left out.`}
        />
    ) : (
        <div className="grid place-items-stretch gap-1 rounded-2xl bg-accent p-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <SpendingPacePanel
                periods={periods}
                currency={currency}
                pace={pace}
                spent={spent}
            />

            <CategoryBreakdown
                periods={periods}
                currency={currency}
                categories={categories}
            />
        </div>
    );

    return (
        <section className="w-full">
            <div className="mb-4 flex flex-row items-center justify-between gap-2">
                <h2 className="flex flex-row items-center gap-2 text-[18px]! font-bold">
                    Spending this month
                    <InfoPopover title="Spending this month">
                        This chart shows your spending this month compared to
                        last month and a typical month. Transfers between your
                        accounts and receipts marked Ignore are excluded. A
                        typical month averages the last three complete months
                        that have bank activity.
                    </InfoPopover>
                </h2>

                <p className="text-[15px]! font-normal">
                    <Link
                        href={transactionsHref(periods.current)}
                        className="w-full hover:no-underline!"
                    >
                        <Button
                            variant="ghost"
                            className="group/button h-8 min-h-0! w-full items-center justify-center gap-1 py-0.5 text-center hover:bg-primary/10 hover:text-primary"
                        >
                            View transactions
                            <IconArrowRight
                                stroke={3}
                                className="size-4 opacity-30 transition-[opacity,translate] duration-200 group-hover/button:translate-x-0.5 group-hover/button:opacity-100"
                            />
                        </Button>
                    </Link>
                </p>
            </div>

            <div className="flex-1">{body}</div>
        </section>
    );
};

/**
 * Describes a category against its baseline and signals when the meter should use its warning colour.
 * Differences below one dollar or two percent of typical spending are treated as level.
 */
const compareCategory = (
    row: CategoryRow,
    currency: string,
):
    | { over: boolean; caption: undefined }
    | { over: boolean; caption: string } => {
    const { typical, current } = row;
    if (typical === null) return { over: false, caption: undefined };
    if (typical === 0)
        return { over: false, caption: "Not usually part of your spending" };

    const baseline = money(typical, currency, true);
    const gap = current - typical;
    const level = Math.abs(gap) < Math.max(1, typical * 0.02);
    const over = typical > 0 && gap > 0 && !level;

    if (current === 0)
        return { over, caption: `Typically ~${baseline} a month` };
    if (level) return { over, caption: `In line with a typical ${baseline}` };

    // Keep the spoken comparison consistent with the warning fill and direction icon.
    const caption = over
        ? `${money(gap, currency, true)} above a typical ${baseline}`
        : `${money(-gap, currency, true)} below a typical ${baseline}`;

    return { over, caption };
};

/**
 * One category's spending this month against a typical month.
 *
 * The bar is this month so far; the upright marker is a typical month. A bar
 * that passes its marker switches to the warning fill and says so in words.
 *
 * @param props.row - The category comparison.
 * @param props.scale - The amount that spans the full track.
 * @param props.currency - The reporting currency.
 */
const CategoryMeter = ({
    row,
    scale,
    currency,
}: {
    row: CategoryRow;
    scale: number;
    currency: string;
}) => {
    const amount = (value: number) => money(value, currency, true);
    const typical = row.typical ?? 0;
    const width = scale > 0 ? Math.min(100, (row.current / scale) * 100) : 0;
    const marker = scale > 0 ? Math.min(100, (typical / scale) * 100) : 0;

    const { over, caption } = compareCategory(row, currency);

    const name = row.href ? (
        <Link
            href={row.href}
            className="truncate font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
        >
            {row.name}
        </Link>
    ) : (
        <span className="truncate font-medium">{row.name}</span>
    );

    return (
        <li>
            <div className="flex items-baseline justify-between gap-3 text-sm">
                {name}

                <span className="shrink-0 font-medium tabular-nums">
                    {amount(row.current)}
                </span>
            </div>

            <div
                aria-hidden="true"
                className="relative mt-2 h-2 rounded-full bg-kumo-tint"
            >
                <div
                    className={cn(
                        "h-full rounded-full",
                        over ? "bg-amber-500" : "bg-primary dark:bg-[#6b93ff]",
                    )}
                    style={{ width: `${width}%` }}
                />

                {typical > 0 && (
                    <span
                        className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-foreground/60 ring-2 ring-background"
                        style={{ left: `${marker}%` }}
                    />
                )}
            </div>

            <p
                className={cn(
                    "mt-1.5 flex w-auto items-center gap-1 text-xs",
                    over
                        ? "text-amber-800 dark:text-amber-300"
                        : "text-kumo-subtle",
                )}
            >
                {over && (
                    <IconArrowUpRight
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                    />
                )}

                {caption}
            </p>
        </li>
    );
};

interface SpendingPanelProps {
    periods: OverviewPeriods;
    currency: string;
    pace: SpendingPace | null;
    spent: number;
    categories: CategoryRow[];
    loading: boolean;
    error: Error | null;
    retry: () => void;
    retrying: boolean;
}

/** Displays the amount spent to date and the chart and estimate when a comparison month exists. */
const SpendingPacePanel = ({
    periods,
    currency,
    pace,
    spent,
}: Pick<
    SpendingPanelProps,
    "periods" | "currency" | "pace" | "spent"
>): ReactElement => {
    const amount = (value: number) => money(value, currency, true);
    const thisMonth = monthName(periods.current.from);
    const lastMonth = monthName(periods.previous.from);

    return (
        <div className="flex h-full min-w-0 flex-col">
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 p-4">
                <div>
                    <p className="text-2xl font-bold tracking-tight">
                        {amount(spent)}
                    </p>

                    <p className="mt-1 text-sm text-kumo-subtle">
                        spent by day{" "}
                        {pace?.day ?? Number(periods.today.slice(8, 10))}
                        {pace && pace.previousToDate > 0
                            ? `, against ${amount(pace.previousToDate)} by this day in ${lastMonth}`
                            : ""}
                    </p>
                </div>
            </div>

            {pace ? (
                <div className="flex-1 grow rounded-xl bg-white p-5">
                    <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
                        <div />

                        <ul className="flex gap-4 text-xs text-kumo-subtle">
                            <li className="flex items-center gap-1.5">
                                <span
                                    aria-hidden="true"
                                    className="h-0.5 w-4 rounded-full bg-primary dark:bg-[#6b93ff]"
                                />

                                {thisMonth}
                            </li>

                            <li className="flex items-center gap-1.5">
                                <span
                                    aria-hidden="true"
                                    className="h-0.5 w-4 rounded-full bg-neutral-400 dark:bg-neutral-500"
                                />

                                {lastMonth}
                            </li>
                        </ul>
                    </div>

                    <div className="-ml-3 h-auto w-[calc(100%+12px)]">
                        <PacePlot
                            points={pace.points}
                            day={pace.day}
                            currency={currency}
                            previousLabel={lastMonth}
                        />
                    </div>

                    <p className="sr-only">
                        {`By day ${pace.day} you have spent ${amount(pace.spent)} this month, compared with ${amount(pace.previousToDate)} by the same day in ${lastMonth}, which finished at ${amount(pace.previousTotal)}.`}
                    </p>

                    <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-kumo-line pt-4">
                        <div>
                            <dt className="text-sm text-kumo-subtle">
                                {lastMonth} in total
                            </dt>

                            <dd className="mt-0.5 text-lg font-semibold">
                                {amount(pace.previousTotal)}
                            </dd>
                        </div>

                        <div>
                            <dt className="flex items-center gap-0.5 text-sm text-kumo-subtle">
                                Month-end estimate
                                <InfoPopover title="Month-end estimate">
                                    Spending so far plus what you spent in{" "}
                                    {lastMonth} after day {pace.day}. It assumes
                                    the rest of {thisMonth} follows last month's
                                    pattern; it is a guide, not a forecast.
                                </InfoPopover>
                            </dt>

                            <dd className="mt-0.5 text-lg font-semibold">
                                {amount(pace.projected)}
                            </dd>
                        </div>
                    </dl>
                </div>
            ) : (
                <p className="mt-4 text-sm text-kumo-subtle">
                    The day-by-day comparison appears once {lastMonth}'s
                    activity has loaded.
                </p>
            )}
        </div>
    );
};

/** Places every category meter on a shared scale, including its typical-month marker when available. */
const CategoryBreakdown = ({
    periods,
    currency,
    categories,
}: Pick<
    SpendingPanelProps,
    "periods" | "currency" | "categories"
>): ReactElement => {
    const scale =
        Math.max(
            0,
            ...categories.map((row) => Math.max(row.current, row.typical ?? 0)),
        ) * 1.08;
    const hasTypical = categories.some((row) => (row.typical ?? 0) > 0);

    return (
        <div className="min-w-0 rounded-xl bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg! font-bold">By category</h3>

                {hasTypical && (
                    <p className="flex items-center gap-1.5 text-xs text-kumo-subtle">
                        <span
                            aria-hidden="true"
                            className="h-3 w-0.5 rounded-full bg-foreground/60"
                        />
                        Typical month, {monthSpan(periods.baseline)}
                    </p>
                )}
            </div>

            <Separator className="my-4 opacity-60" />

            <ul className="space-y-2 divide-y divide-kumo-line/50 *:pb-2">
                {categories.map((row) => (
                    <CategoryMeter
                        key={row.name}
                        row={row}
                        scale={scale}
                        currency={currency}
                    />
                ))}
            </ul>
        </div>
    );
};
