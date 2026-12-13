"use client";

import dayjs from "@repo/dayjs";
import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { Timestamp, useTimeZone } from "@repo/design-system/components/time";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import {
    civilDayNumber,
    civilPartsIn,
    parseTemporal,
} from "@repo/design-system/lib/time";
import { capitalFirstChar, cn } from "@repo/design-system/lib/utils";
import {
    IconBarrierBlock,
    IconCheck,
    IconGavel,
    IconHandStop,
    IconProgressX,
    type IconProps,
    IconX,
} from "@tabler/icons-react";
import type { ReactElement } from "react";
import {
    activeRun,
    type JobRun,
    type JobSchedule,
    jobCounts,
    jobRunError,
    jobStatus,
} from "@/lib/jobs/model";
import { mapJobSummaryItems } from "./summary-items";

const LONG_RUNNING_JOB_THRESHOLD_MS = 5 * 60 * 1_000; // 5 minutes
const TRIGGER_LABELS: Record<JobRun["trigger"], string> = {
    manual: "Manual",
    scheduled: "Scheduled",
    rule_change: "Rule change",
};

/**
 * Displays job progress and results with timestamps in the account or viewer time zone.
 *
 * @param props - The run, schedule and optional cancellation action.
 */
export const JobHistoryRow = ({
    run,
    job,
    busy,
    cancel,
}: {
    run: JobRun;
    job: JobSchedule | undefined;
    schedules: JobSchedule[];
    busy: boolean;
    cancel?: (run: JobRun) => void;
}): ReactElement => {
    const summary = mapJobSummaryItems(run);
    const error = jobRunError(run.error_code);
    const counts = jobCounts(run, false, false);
    const status = jobStatus(run.status, counts);

    // Compare instants using the same parser and calendar as the time cells
    const { accountZone, viewerZone } = useTimeZone();

    // Prefer the configured account zone for the run's displayed timestamps
    const displayZone = accountZone ?? viewerZone;
    const now = dayjs();
    const isRunning = run.status === "running";
    const canCancel = activeRun(run) && cancel !== undefined;

    // Compare parsed instants for elapsed durations and label thresholds
    const startedAt = parseTemporal(run.started_at)?.epochMs;
    const finishedAt = parseTemporal(run.finished_at)?.epochMs;
    const startedWithinLastHour =
        startedAt !== undefined &&
        startedAt > now.subtract(1, "hour").valueOf();
    const startedWithinSameDay =
        startedAt !== undefined &&
        civilDayNumber(civilPartsIn(displayZone, startedAt)) ===
            civilDayNumber(civilPartsIn(displayZone, now.valueOf()));
    const finishedWithinLastDay =
        finishedAt !== undefined &&
        finishedAt > now.subtract(24, "hour").valueOf();

    // Use milliseconds for elapsed time and the long-running warning
    const runDurationMs =
        startedAt !== undefined && finishedAt !== undefined
            ? finishedAt - startedAt
            : null;
    const isLongRunningJob =
        runDurationMs != null && runDurationMs > LONG_RUNNING_JOB_THRESHOLD_MS;
    const runDurationSeconds = Math.floor((runDurationMs ?? 0) / 1_000);

    // Keep the compact summary focused on outcomes and show zero counts when there is an error
    const summaryItems = summary.filter(
        (item) => item.label !== "processed" && (item.count !== "0" || error),
    );

    return (
        <div
            id={`history-${run.job_id}`}
            className="group text-body target:bg-info-soft grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-x-2 gap-y-1 border-b border-b-kumo-line/60 px-5 py-4 text-base transition-colors last:border-0 focus-within:bg-primary/5 hover:bg-primary/5 xl:gap-6"
        >
            <span
                className="col-start-1 row-start-1 flex flex-row items-center gap-2 xl:col-start-auto xl:row-start-auto xl:text-base"
                data-slot="job-name-cell"
            >
                {/* Cancel requested indicator */}

                {run.cancel_requested_at && activeRun(run) && (
                    <Tooltip>
                        <TooltipTrigger delay={250} className="cursor-help">
                            <div className="relative flex size-6 items-center gap-2 text-black/20">
                                <IconHandStop
                                    stroke={2}
                                    className="z-0 size-5"
                                />

                                <span className="group-hover:bg-f3f6fe! absolute right-0 bottom-0 z-1 flex size-3.5 items-center justify-center rounded-full bg-white dark:bg-kumo-base">
                                    <Spinner className="size-2.5 text-primary" />
                                </span>
                            </div>
                        </TooltipTrigger>

                        <TooltipContent className="max-w-44 text-center">
                            Job cancellation requested. Waiting for the current
                            work to stop.
                        </TooltipContent>
                    </Tooltip>
                )}

                <span className="flex flex-row items-center gap-4 truncate">
                    <span className="font-semibold">
                        {job?.label ?? "Unavailable job"}
                    </span>

                    {summaryItems.length > 0 && run.status !== "running" && (
                        <Tooltip>
                            <TooltipTrigger
                                delay={250}
                                aria-label={summaryItems
                                    .map(
                                        ({ count, label }) =>
                                            `${count} ${label}`,
                                    )
                                    .join(", ")}
                                className="h-5 min-h-[unset]! cursor-help"
                            >
                                <span className="flex flex-row items-center gap-2 text-xs">
                                    {summaryItems.map((item) => {
                                        const { Icon, label, count, colour } =
                                            item;

                                        return (
                                            <span
                                                className="flex flex-row items-center gap-0.5 text-kumo-subtle"
                                                key={label}
                                            >
                                                <Icon
                                                    stroke={2}
                                                    className={cn(
                                                        "h-3.5 w-auto shrink-0 grow-0",
                                                        colour,
                                                    )}
                                                />

                                                {count}
                                            </span>
                                        );
                                    })}
                                </span>
                            </TooltipTrigger>

                            <TooltipContent className="flex w-full max-w-44 min-w-36 flex-col items-start gap-0 p-0 text-center">
                                <p className="w-full border-b border-b-white/20 px-3 py-2 text-left text-sm font-semibold">
                                    Job summary
                                </p>

                                <span className="flex w-full min-w-fit flex-col items-start gap-1 px-2.5 py-2.5">
                                    {summary.map((item) => {
                                        const { Icon, label, count } = item;

                                        return (
                                            <span
                                                className="flex w-full flex-row items-center gap-4 text-sm"
                                                key={label}
                                            >
                                                <span className="flex flex-row items-center gap-2">
                                                    <Icon
                                                        stroke={2}
                                                        className="size-4 h-4 w-auto"
                                                    />

                                                    <span className="truncate font-semibold">
                                                        {capitalFirstChar(
                                                            label,
                                                        )}
                                                    </span>
                                                </span>

                                                <span className="ml-auto self-end text-right">
                                                    {count}
                                                </span>
                                            </span>
                                        );
                                    })}
                                </span>
                            </TooltipContent>
                        </Tooltip>
                    )}
                </span>
            </span>

            <span
                className="col-start-1 row-start-2 flex flex-row items-center gap-2 xl:col-start-auto xl:row-start-auto xl:text-base"
                data-slot="status-cell"
            >
                <Tooltip>
                    <TooltipTrigger
                        delay={250}
                        className={cn(
                            "flex min-h-[unset]!",
                            error
                                ? "cursor-help"
                                : "pointer-events-none! cursor-default",
                        )}
                    >
                        <Badge
                            variant={
                                run.status === "failed" ||
                                run.status === "timed_out" ||
                                run.status === "interrupted"
                                    ? "destructive"
                                    : "secondary"
                            }
                            className={cn(
                                isRunning
                                    ? "gap-1.5 bg-green-600 pr-2 pl-1.5 text-white!"
                                    : run.status === "completed" ||
                                        status === "Completed"
                                      ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300"
                                      : status === "Partially completed"
                                        ? "bg-yellow-50 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300"
                                        : "text-gray-600",
                            )}
                        >
                            {/* Running job indicator */}

                            {isRunning ? (
                                <>
                                    <Spinner
                                        className="size-4 text-white! opacity-100!"
                                        weight={3.5}
                                        opacity={1}
                                    />
                                    Running
                                </>
                            ) : (
                                <>
                                    {/* Icon based on status */}

                                    <JobStatusIcon
                                        status={run.status}
                                        stroke={2}
                                        className="size-4"
                                    />

                                    {/* Status text */}

                                    {status}
                                </>
                            )}
                        </Badge>
                    </TooltipTrigger>

                    {canCancel && (
                        <Button
                            variant="secondary"
                            size="sm"
                            aria-label="Cancel run"
                            disabled={busy || !!run.cancel_requested_at}
                            className="group/button flex h-7! min-h-[unset]! shrink-0! items-center! justify-center! gap-0 overflow-hidden bg-red-300/10 text-center text-red-950! ring-red-300/20! transition-all hover:bg-red-600/5! hover:text-red-700! hover:ring-red-600/10!"
                            onClick={() => cancel?.(run)}
                        >
                            <IconBarrierBlock
                                stroke={2}
                                className="size-4! shrink-0 grow-0"
                            />

                            <span className="w-0 opacity-0 transition-all group-hover/button:ml-1 group-hover/button:w-9.5 group-hover/button:opacity-100">
                                Cancel
                            </span>
                        </Button>
                    )}

                    {error && (
                        <TooltipContent className="w-full max-w-44 min-w-36 text-center text-xs font-medium">
                            {error}
                        </TooltipContent>
                    )}
                </Tooltip>
            </span>

            <span
                className="col-start-1 row-start-3 text-sm xl:col-start-auto xl:row-start-auto"
                data-slot="trigger-cell"
            >
                {TRIGGER_LABELS[run.trigger]}
            </span>

            <span
                className="col-start-1 row-start-4 text-sm text-kumo-subtle xl:col-start-auto xl:row-start-auto"
                data-slot="started-cell"
            >
                <Timestamp
                    value={run.started_at}
                    preset="dateTime"
                    format={startedWithinSameDay ? "h:mm a" : undefined}
                >
                    {startedWithinLastHour
                        ? dayjs(startedAt).from(now)
                        : undefined}
                </Timestamp>
            </span>

            <span
                className="col-start-1 row-start-5 flex flex-row flex-wrap items-center gap-1 text-sm text-kumo-subtle xl:col-start-auto xl:row-start-auto"
                data-slot="finished-cell"
            >
                <Timestamp value={run.finished_at} preset="dateTime">
                    {finishedWithinLastDay
                        ? dayjs(finishedAt).from(now)
                        : undefined}
                </Timestamp>
            </span>

            <span
                className="col-start-1 row-start-5 text-sm text-kumo-subtle xl:col-start-auto xl:row-start-auto"
                data-slot="duration-cell"
            >
                {!isRunning && runDurationMs != null && runDurationMs >= 0 ? (
                    <span
                        className={cn(
                            isLongRunningJob && "font-semibold text-red-600",
                        )}
                    >
                        {runDurationSeconds >= 1 && runDurationSeconds < 60
                            ? `${runDurationSeconds} seconds`
                            : runDurationSeconds < 2
                              ? "<1s"
                              : dayjs.duration(runDurationMs).humanize()}
                    </span>
                ) : null}
            </span>
        </div>
    );
};

const JobStatusIcon = ({
    status,
    ...props
}: { status: JobRun["status"] } & IconProps): ReactElement | undefined =>
    status === "failed" ? (
        <IconX {...props} />
    ) : status === "timed_out" ? (
        <IconProgressX {...props} />
    ) : status === "interrupted" ? (
        <IconGavel {...props} />
    ) : status === "running" ? undefined : (
        <IconCheck {...props} />
    );
