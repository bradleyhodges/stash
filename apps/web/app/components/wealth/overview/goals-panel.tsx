import Link from "next/link";
import type { JSX } from "react";
import { Loading } from "@/app/components/loading";
import { money, percent } from "@/lib/wealth/format";
import {
    type GoalOutlook,
    type GoalStatus,
    monthYear,
} from "@/lib/wealth/overview";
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
import { ProgressTrack, ToneBadge, type VisualTone } from "../shared/visuals";
import { PanelError } from "./panel-state";

/** The number of goals that fit beside the debts panel without scrolling. */
const VISIBLE_GOALS = 3;

const STATUS: Record<GoalStatus, { label: string; tone: VisualTone }> = {
    behind: { label: "Behind", tone: "amber" },
    overdue: { label: "Past target date", tone: "amber" },
    unplanned: { label: "No plan yet", tone: "blue" },
    "on-track": { label: "On track", tone: "green" },
    complete: { label: "Reached", tone: "green" },
};

/**
 * Progress towards savings goals, with a projection from planned contributions.
 *
 * @param props.goals - Ranked goal outlooks; null while the plan loads.
 * @param props.error - A failure loading the plan.
 * @param props.retry - Retries the plan request.
 * @param props.retrying - Whether a retry is in flight.
 */
export const GoalsPanel = ({
    goals,
    error,
    retry,
    retrying,
}: {
    goals: GoalOutlook[] | null;
    error: Error | null;
    retry: () => void;
    retrying: boolean;
}): JSX.Element => {
    const visible = goals?.slice(0, VISIBLE_GOALS) ?? [];

    // Choose the body for the loading, failed, empty and ready states.
    const body = goals ? (
        goals.length === 0 ? (
            <EmptyState
                className="rounded-lg"
                title="No goals yet"
                description="Set a target, like an emergency fund or a holiday, and plan a monthly amount to see when you'll reach it."
                action={<TextLink href="/goals/new">Create a goal</TextLink>}
            />
        ) : (
            <ul className="space-y-5">
                {visible.map((outlook) => {
                    const status = STATUS[outlook.status];

                    return (
                        <li key={outlook.goal.id} className="space-y-2">
                            <div className="flex items-start justify-between gap-3">
                                <Link
                                    href={
                                        outlook.goal.href ??
                                        `/goals/${outlook.goal.id}`
                                    }
                                    className="min-w-0 truncate text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                                >
                                    {outlook.goal.name}
                                </Link>

                                <ToneBadge tone={status.tone}>
                                    {status.label}
                                </ToneBadge>
                            </div>

                            <ProgressTrack
                                value={outlook.percent}
                                label={`${outlook.goal.name}: ${percent(outlook.percent, 0)} saved`}
                                tone={status.tone}
                            />

                            <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs">
                                <span className="tabular-nums">
                                    <span className="font-medium">
                                        {money(
                                            outlook.goal.savedAmount,
                                            outlook.goal.currency,
                                            true,
                                        )}
                                    </span>{" "}
                                    <span className="text-kumo-subtle">
                                        of{" "}
                                        {money(
                                            outlook.goal.targetAmount,
                                            outlook.goal.currency,
                                            true,
                                        )}
                                    </span>
                                </span>

                                <span className="text-kumo-subtle">
                                    {outlookSentence(outlook)}
                                </span>
                            </div>
                        </li>
                    );
                })}
            </ul>
        )
    ) : error ? (
        <PanelError
            message="Your goals could not be loaded."
            retry={retry}
            retrying={retrying}
        />
    ) : (
        <Loading label="Loading goals">
            <ul className="space-y-5">
                {["Emergency fund", "Holiday", "House deposit"].map((goal) => (
                    <li key={goal} className="space-y-2">
                        <p className="text-sm font-medium">{goal}</p>

                        <div skullet-block="" className="h-2 rounded-full" />

                        <p className="text-xs">$1,234 saved of $5,000</p>
                    </li>
                ))}
            </ul>
        </Loading>
    );

    return (
        <Section className="h-full *:data-[slot=frame]:h-full">
            <SectionHeader>
                <div>
                    <div className="flex items-center gap-0.5">
                        <SectionTitle>Goals</SectionTitle>

                        <InfoPopover title="Goals">
                            Projections use the monthly contributions planned
                            for each goal in Budget. They assume those amounts
                            continue unchanged and exclude any interest earned.
                        </InfoPopover>
                    </div>

                    <SectionDescription>
                        {goals && goals.length > VISIBLE_GOALS
                            ? `${VISIBLE_GOALS} of ${goals.length}, those needing attention first`
                            : "Progress and when you'll get there"}
                    </SectionDescription>
                </div>

                <TextLink href="/goals">All goals</TextLink>
            </SectionHeader>

            <SectionContent className="flex-1">{body}</SectionContent>
        </Section>
    );
};

/**
 * Explains a goal's outlook in one sentence.
 *
 * @param outlook - The goal's projection.
 * @returns A short description of when, or whether, the target is met.
 */
const outlookSentence = (outlook: GoalOutlook): string => {
    const amount = (value: number) => money(value, outlook.goal.currency, true);
    const target = outlook.goal.targetDate;

    if (outlook.status === "complete") return "Target reached";

    if (outlook.status === "overdue")
        return `${amount(outlook.remaining)} to go; the target was ${target ? monthYear(target) : "earlier"}`;

    if (outlook.status === "unplanned")
        return "Plan a monthly contribution to see when you'll get there";

    if (outlook.status === "behind" && target)
        return `${amount(outlook.shortfall ?? 0)} more a month would reach it by ${monthYear(target)}`;

    return outlook.projected
        ? `About ${monthYear(outlook.projected)} at ${amount(outlook.monthly ?? 0)} a month`
        : "On track";
};
