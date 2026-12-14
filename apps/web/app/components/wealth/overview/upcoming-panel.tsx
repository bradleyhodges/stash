import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import dayjs from "@repo/dayjs";
import { Button } from "@repo/design-system/components/button";
import { Separator } from "@repo/design-system/components/separator";
import type { PlanOccurrence } from "@repo/shared/budget/types";
import { IconArrowRight } from "@tabler/icons-react";
import Link from "next/link";
import type { JSX } from "react";
import { Fragment } from "react";
import { Loading } from "@/app/components/loading";
import { money } from "@/lib/wealth/format";
import type { UpcomingPayments } from "@/lib/wealth/overview";
import { EmptyState } from "../shared/empty-state";
import { InfoPopover } from "../shared/info-popover";
import { TextLink } from "../shared/text-link";
import styles from "../shared/visuals.module.css";
import { relativeDay } from "./dates";
import { PanelError } from "./panel-state";

/** Enough rows to cover a typical fortnight without crowding the column. */
const VISIBLE_OCCURRENCES = 8;

/**
 * The next fortnight of scheduled income and payments.
 *
 * @param props.upcoming - The scheduled occurrences; null while loading.
 * @param props.error - A failure loading the plan.
 * @param props.retry - Retries the plan request.
 * @param props.retrying - Whether a retry is in flight.
 */
export const UpcomingPanel = ({
    upcoming,
    error,
    retry,
    retrying,
}: {
    upcoming: UpcomingPayments | null;
    error: Error | null;
    retry: () => void;
    retrying: boolean;
}): JSX.Element => {
    const visible = upcoming?.occurrences.slice(0, VISIBLE_OCCURRENCES) ?? [];
    const hidden = (upcoming?.occurrences.length ?? 0) - visible.length;

    // Choose the body for the loading, failed, empty and ready states.
    const body = upcoming ? (
        upcoming.occurrences.length === 0 ? (
            <EmptyState
                className="rounded-lg"
                title="Nothing scheduled"
                description="No income, bills or repayments fall in the next 14 days. Add regular payments in Budget to see them here."
                action={<TextLink href="/budget">Open Budget</TextLink>}
            />
        ) : (
            <>
                <dl className="grid grid-cols-2 gap-4 px-3 py-3 text-center">
                    <div>
                        <dt className="flex flex-row items-center justify-center gap-1 text-sm text-kumo-subtle">
                            Going out{" "}
                        </dt>

                        <dd className="mt-0.5 flex flex-row items-center justify-center gap-1 text-lg font-semibold text-red-800">
                            -{money(upcoming.outgoing, upcoming.currency, true)}
                        </dd>
                    </div>

                    <div className="border-l-2 border-kumo-line">
                        <dt className="flex flex-row items-center justify-center gap-1 text-sm text-kumo-subtle">
                            Coming in
                        </dt>

                        <dd className="mt-0.5 flex flex-row items-center justify-center gap-1 text-lg font-semibold text-emerald-700">
                            +{money(upcoming.incoming, upcoming.currency, true)}
                        </dd>
                    </div>
                </dl>

                <div className="-mx-3 mt-4 space-y-3 px-3">
                    {byDate(visible).map(([date, rows]) => (
                        <Fragment key={date}>
                            <section
                                aria-label={relativeDay(
                                    date,
                                    upcoming.range.from,
                                )}
                                className="flex flex-row gap-3 px-3"
                            >
                                <div className="flex flex-row items-start gap-2">
                                    <div className="flex size-11 shrink-0 grow-0 flex-col items-center justify-center gap-0.5 rounded-lg bg-accent text-center">
                                        {/* {relativeDay(date, upcoming.range.from)} */}

                                        <span className="text-base leading-none font-bold">
                                            {dayjs(date).format("D")}
                                        </span>

                                        <span className="text-[11px] leading-none font-medium text-kumo-subtle">
                                            {dayjs(date).format("MMM")}
                                        </span>
                                    </div>
                                </div>

                                <ul className="w-full">
                                    {rows.map((row) => {
                                        const income =
                                            row.entry.direction === "income";

                                        return (
                                            <li key={row.id}>
                                                <Link
                                                    href={row.entry.href}
                                                    className={`${styles.rowLink} flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-1.5 focus-visible:outline-2 focus-visible:outline-primary`}
                                                >
                                                    <span className="max-w-[80%] min-w-0">
                                                        <span className="block w-full truncate text-sm font-medium">
                                                            {row.entry.name}
                                                        </span>

                                                        <span className="block text-xs text-kumo-subtle">
                                                            {
                                                                PLAN_FREQUENCIES[
                                                                    row.entry
                                                                        .frequency
                                                                ]
                                                            }

                                                            {income
                                                                ? " income"
                                                                : ""}
                                                        </span>
                                                    </span>

                                                    <span
                                                        className={`shrink-0 text-sm font-bold tabular-nums ${income ? "text-emerald-700 dark:text-emerald-400" : "text-gray-700"}`}
                                                    >
                                                        {income ? "+" : "-"}

                                                        {money(
                                                            row.entry.amount,
                                                            row.entry.currency,
                                                            true,
                                                        )}
                                                    </span>
                                                </Link>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>

                            <Separator className="bg-accent last-of-type:hidden" />
                        </Fragment>
                    ))}
                </div>

                {hidden > 0 && (
                    <div className="p-2 pt-0">
                        <Link
                            href="/bills"
                            className="w-full hover:no-underline!"
                        >
                            <Button
                                variant="secondary"
                                className="group/button h-10 w-full items-center justify-center gap-1 text-center hover:text-primary not-disabled:hover:bg-primary/10"
                            >
                                See {hidden} more in the bills calendar{" "}
                                <IconArrowRight
                                    stroke={3}
                                    className="size-4 opacity-30 transition-[opacity,translate] duration-200 group-hover/button:translate-x-0.5 group-hover/button:opacity-100"
                                />
                            </Button>
                        </Link>
                    </div>
                )}
            </>
        )
    ) : error ? (
        <PanelError
            message="Your plan could not be loaded, so upcoming payments are unavailable."
            retry={retry}
            retrying={retrying}
        />
    ) : (
        <Loading label="Loading upcoming payments">
            <div className="grid grid-cols-2 gap-4 px-3 py-3 text-center">
                {["Going out", "Coming in"].map((label) => (
                    <div key={label}>
                        <p className="text-sm">{label}</p>

                        <p className="mt-0.5 text-lg font-semibold">$1,234</p>
                    </div>
                ))}
            </div>

            <div className="space-y-3 p-3">
                {["Housing", "Utilities", "Insurance"].map((name) => (
                    <div key={name} className="flex items-center gap-2 text-sm">
                        <div
                            skullet-block=""
                            className="size-11 shrink-0 rounded-lg"
                        />

                        <span className="flex-1">{name}</span>

                        <span>$123.45</span>
                    </div>
                ))}
            </div>
        </Loading>
    );

    return (
        <section className="rounded-xl border-2 border-accent bg-accent">
            <div className="px-5 py-2.5">
                <div className="flex flex-row items-center justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                        <h2 className="text-[15px]! font-bold">
                            Upcoming payments
                        </h2>

                        <p className="text-xs font-normal text-kumo-subtle">
                            Next 14 days
                        </p>
                    </div>

                    <InfoPopover title="Coming up">
                        Income, bills and repayments scheduled in Budget for the
                        next 14 days, including today. Planned dates are not
                        payment confirmations, and items hidden from the bills
                        calendar are hidden here too.
                    </InfoPopover>
                </div>
            </div>

            <div className="flex-1 rounded-xl bg-white p-1">{body}</div>
        </section>
    );
};

/**
 * Groups consecutive occurrences under their calendar date.
 *
 * @param occurrences - Occurrences already sorted by date.
 * @returns Date groups in order.
 */
const byDate = (
    occurrences: PlanOccurrence[],
): Array<[string, PlanOccurrence[]]> => {
    const groups = new Map<string, PlanOccurrence[]>();

    for (const occurrence of occurrences)
        groups.set(occurrence.date, [
            ...(groups.get(occurrence.date) ?? []),
            occurrence,
        ]);

    return [...groups];
};
