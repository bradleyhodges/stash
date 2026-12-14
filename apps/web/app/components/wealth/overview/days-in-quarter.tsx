"use client";

import { Button } from "@repo/design-system/components/button";
import { Progress } from "@repo/design-system/components/progress";
import { useTickingLabel } from "@repo/design-system/components/time/use-ticking-label";
import { financialQuarterAt } from "@repo/shared/wealth/financial-calendar";
import type { JSX } from "react";
import { Loading } from "@/app/components/loading";
import type { useCalendarPreferences } from "@/lib/wealth/calendar-preferences";
import { InfoPopover } from "../shared/info-popover";
import { TextLink } from "../shared/text-link";
import { QuarterSample } from "./sample";

const QUARTER_DATE_FORMATTER = new Intl.DateTimeFormat("en-AU", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
});

/**
 * Displays account-specific quarter progress across midnight and tab suspension.
 *
 * @param props - The dashboard's calendar preferences query.
 * @returns The quarter countdown, or its loading or retry state.
 */
export const DaysInQuarter = ({
    query,
}: {
    query: ReturnType<typeof useCalendarPreferences>;
}): JSX.Element => {
    const preferences = query.data;
    const signature = JSON.stringify(preferences);

    // Update the countdown at minute boundaries, including midnight in the selected zone
    const calendar = useTickingLabel(
        (now) =>
            preferences
                ? {
                      ...financialQuarterAt(new Date(now), preferences),
                      signature,
                      ttl: 60_000 - (now % 60_000),
                  }
                : null,
        signature ?? "",
        !!preferences,
    );

    // Wait for the new countdown after settings change so old dates cannot flash
    const current = calendar?.signature === signature ? calendar : null;

    return (
        <div className="flex w-full min-w-0 flex-col rounded-xl bg-accent/80 px-6 py-5 pb-4">
            <h2 className="flex flex-row items-center justify-between gap-2 text-[15px]! font-bold">
                <span>
                    {current ? (
                        <>
                            FY
                            {current.startYear === current.endYear
                                ? current.endYear
                                : `${String(current.startYear).slice(-2)}–${String(current.endYear).slice(-2)}`}
                            {" · "}Q{current.quarter}
                        </>
                    ) : (
                        "Financial quarter"
                    )}
                </span>

                <InfoPopover title="Financial quarter">
                    Days remaining include today, using your calendar time zone
                    {preferences
                        ? ` (${preferences.timeZone.replace(/_/g, " ")})`
                        : ""}
                    . The bar shows full days elapsed. Quarters begin every
                    three months from your financial-year start date; a shorter
                    month uses its last day. These preferences change this
                    countdown, not your transactions, reports or snapshot dates.
                    <TextLink href="/settings/preferences">
                        Calendar preferences
                    </TextLink>
                </InfoPopover>
            </h2>

            {query.error ? (
                <div
                    role="alert"
                    className="mt-3 space-y-2 text-sm text-kumo-subtle"
                >
                    <p>Your calendar couldn't be updated.</p>

                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={query.isFetching}
                        onClick={() => void query.refetch()}
                    >
                        {query.isFetching ? "Updating…" : "Try again"}
                    </Button>
                </div>
            ) : !current ? (
                <Loading label="Loading your calendar…">
                    <QuarterSample />
                </Loading>
            ) : null}

            {current && (
                <>
                    <div className="mt-3 flex flex-row items-baseline gap-2">
                        <p className="text-2xl font-bold">
                            {current.daysRemaining}
                        </p>

                        <span className="text-sm text-kumo-subtle">
                            {current.daysRemaining === 1
                                ? "day left until quarter end"
                                : "days left until quarter end"}
                        </span>
                    </div>

                    <Progress
                        value={current.elapsedDays}
                        max={current.daysInQuarter}
                        aria-label="Financial quarter elapsed"
                        aria-valuetext={`${current.elapsedDays} of ${current.daysInQuarter} days elapsed; ${current.daysRemaining} ${current.daysRemaining === 1 ? "day" : "days"} remaining, including today`}
                        className="mt-2 mb-1.5 h-1.75 w-full **:data-[slot='progress-indicator']:rounded-full **:data-[slot='progress-indicator']:transition-transform **:data-[slot='progress-track']:bg-gray-300/60 **:data-[slot='progress-indicator']:motion-reduce:transition-none"
                    />

                    <div className="flex flex-row items-center justify-between gap-2 text-[11px] text-kumo-subtle">
                        <time dateTime={current.startDate}>
                            {formatDate(current.startDate)}
                        </time>

                        <time dateTime={current.endDate}>
                            {formatDate(current.endDate)}
                        </time>
                    </div>
                </>
            )}
        </div>
    );
};

/** Display civil dates without shifting them into the browser's local time zone. */
const formatDate = (date: string): string =>
    QUARTER_DATE_FORMATTER.format(new Date(`${date}T00:00:00Z`));
