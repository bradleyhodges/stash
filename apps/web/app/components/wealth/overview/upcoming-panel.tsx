import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import type { PlanOccurrence } from "@repo/database/budget/types";
import Link from "next/link";

import { money } from "@/lib/wealth/format";
import type { UpcomingPayments } from "@/lib/wealth/overview";

import { EmptyState } from "../shared/empty-state";
import { InfoPopover } from "../shared/info-popover";
import {
    Section,
    SectionContent,
    SectionDescription,
    SectionHeader,
    SectionTitle,
} from "../shared/section";
import { TextLink } from "../shared/text-link";
import styles from "../shared/visuals.module.css";
import { relativeDay } from "./dates";
import { PanelError, PanelSkeleton } from "./panel-state";

/** Enough rows to cover a typical fortnight without crowding the column. */
const VISIBLE_OCCURRENCES = 8;

/**
 * Groups consecutive occurrences under their calendar date.
 *
 * @param occurrences - Occurrences already sorted by date.
 * @returns Date groups in order.
 */
const byDate = (occurrences: PlanOccurrence[]) => {
    const groups = new Map<string, PlanOccurrence[]>();

    for (const occurrence of occurrences)
        groups.set(occurrence.date, [
            ...(groups.get(occurrence.date) ?? []),
            occurrence,
        ]);

    return [...groups];
};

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
}) => {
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
                <dl className="grid grid-cols-2 gap-4 border-b border-kumo-line pb-4">
                    <div>
                        <dt className="text-sm text-kumo-subtle">Going out</dt>
                        <dd className="mt-0.5 text-lg font-semibold">
                            {money(upcoming.outgoing, upcoming.currency, true)}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-sm text-kumo-subtle">Coming in</dt>
                        <dd className="mt-0.5 text-lg font-semibold">
                            {money(upcoming.incoming, upcoming.currency, true)}
                        </dd>
                    </div>
                </dl>

                <div className="-mx-2 space-y-3">
                    {byDate(visible).map(([date, rows]) => (
                        <section
                            key={date}
                            aria-label={relativeDay(date, upcoming.range.from)}
                        >
                            <h3 className="px-2 text-xs! font-medium text-kumo-subtle">
                                {relativeDay(date, upcoming.range.from)}
                            </h3>
                            <ul className="mt-1">
                                {rows.map((row) => {
                                    const income =
                                        row.entry.direction === "income";

                                    return (
                                        <li key={row.id}>
                                            <Link
                                                href={row.entry.href}
                                                className={`${styles.rowLink} flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 py-1.5 focus-visible:outline-2 focus-visible:outline-primary`}
                                            >
                                                <span className="min-w-0">
                                                    <span className="block truncate text-sm font-medium">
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
                                                    className={`shrink-0 text-sm font-medium tabular-nums ${income ? "text-emerald-700 dark:text-emerald-400" : ""}`}
                                                >
                                                    {income ? "+" : ""}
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
                    ))}
                </div>

                {hidden > 0 && (
                    <TextLink href="/bills">
                        {hidden} more in the bills calendar
                    </TextLink>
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
        <PanelSkeleton label="Loading upcoming payments" rows={4} />
    );

    return (
        <Section className="h-full [&>[data-slot=frame]]:h-full">
            <SectionHeader>
                <div>
                    <div className="flex items-center gap-0.5">
                        <SectionTitle>Coming up</SectionTitle>
                        <InfoPopover title="Coming up">
                            Income, bills and repayments scheduled in Budget for
                            the next 14 days, including today. Planned dates are
                            not payment confirmations, and items hidden from the
                            bills calendar are hidden here too.
                        </InfoPopover>
                    </div>
                    <SectionDescription>The next 14 days</SectionDescription>
                </div>
                <TextLink href="/bills">Bills calendar</TextLink>
            </SectionHeader>
            <SectionContent className="flex-1">{body}</SectionContent>
        </Section>
    );
};
