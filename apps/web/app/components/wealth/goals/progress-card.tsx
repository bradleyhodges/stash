import { IconCalendar, IconCheck, IconTarget } from "@tabler/icons-react";
import type { JSX, ReactNode } from "react";
import { dateLabel, money } from "@/lib/wealth/format";
import { goalProgress } from "@/lib/wealth/presentation";
import type { Goal } from "@/lib/wealth/types";
import { ProgressTrack, ToneBadge } from "../shared/visuals";
import styles from "../shared/visuals.module.css";

export const GoalProgressCard = ({
    goal,
    asOf,
    actions,
    funding,
}: {
    goal: Goal;
    asOf: string;
    actions?: ReactNode;
    funding?: ReactNode;
}): JSX.Element => {
    const progress = goalProgress(goal, asOf);
    const tone =
        progress.status === "complete"
            ? "green"
            : progress.status === "overdue"
              ? "amber"
              : "blue";

    return (
        <article className={styles.card}>
            <div className="flex items-start justify-between gap-3 border-b border-kumo-line bg-kumo-tint/30 p-4">
                <div className="min-w-0 space-y-2">
                    <ToneBadge tone={tone}>
                        {progress.status === "complete" ? (
                            <IconCheck
                                className="size-3.5"
                                aria-hidden="true"
                            />
                        ) : (
                            <IconTarget
                                className="size-3.5"
                                aria-hidden="true"
                            />
                        )}

                        {progress.status === "complete"
                            ? "Target reached"
                            : progress.status === "overdue"
                              ? "Past target date"
                              : "In progress"}
                    </ToneBadge>

                    <h3 className="leading-6 font-semibold wrap-break-word">
                        {goal.name}
                    </h3>
                </div>

                <div className="flex shrink-0 gap-1">{actions}</div>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
                <div>
                    <p className="text-sm text-kumo-subtle">
                        Set aside · {goal.currency}
                    </p>

                    <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                        {money(goal.savedAmount, goal.currency)}
                    </p>

                    <p className="mt-1 text-sm text-kumo-subtle tabular-nums">
                        of {money(goal.targetAmount, goal.currency)}
                    </p>
                </div>

                <div className="space-y-2">
                    <ProgressTrack
                        value={progress.percent}
                        label={`${goal.name} progress`}
                        tone={tone}
                    />

                    <div className="flex flex-wrap justify-between gap-2 text-sm tabular-nums">
                        <span className="font-medium">
                            {progress.percent.toFixed(0)}% saved
                        </span>

                        <span className="text-kumo-subtle">
                            {progress.status === "complete"
                                ? "Your target is covered"
                                : `${money(progress.remaining, goal.currency)} to go`}
                        </span>
                    </div>
                </div>

                {funding}

                <p className="flex items-center gap-1.5 border-t border-kumo-line pt-3 text-sm text-kumo-subtle">
                    <IconCalendar className="size-3.5" aria-hidden="true" />

                    {goal.targetDate
                        ? `Target ${dateLabel(goal.targetDate)}`
                        : "No deadline set"}
                </p>
            </div>
        </article>
    );
};
