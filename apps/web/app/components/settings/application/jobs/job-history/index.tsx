import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { parseTemporal } from "@repo/design-system/lib/time";
import { cn } from "@repo/design-system/lib/utils";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type { CSSProperties } from "react";
import type { useJobs } from "@/lib/jobs/client";
import {
    type JobRun,
    type JobSchedule,
    jobRequestError,
} from "@/lib/jobs/model";
import { ConfigSubsectionHeader } from "../../config-section";
import { JobHistoryRow } from "./row";

export function JobHistoryPanel({
    history,
    schedules,
    page,
    busy,
    cancel,
    newer,
    older,
}: {
    history: ReturnType<typeof useJobs>;
    schedules: JobSchedule[];
    page: number;
    busy: boolean;
    cancel: (run: JobRun) => void;
    newer: () => void;
    older: (cursor: string) => void;
}) {
    const pending = true; //history.isPending;
    const isFirstLoad = pending && history?.data?.runs?.length === 0;

    return (
        <>
            <ConfigSubsectionHeader title="Run history" />

            {pending && isFirstLoad ? (
                <p
                    role="status"
                    className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-xl border border-kumo-line p-6 py-6 font-semibold text-kumo-subtle"
                >
                    <Spinner className="size-4 text-primary" />
                    Loading run history…
                </p>
            ) : history.error && page > 1 ? (
                <div role="alert" className="space-y-2">
                    <p>
                        {jobRequestError(
                            history.error,
                            "Run history could not be loaded.",
                        )}
                    </p>
                    <Button
                        variant="secondary"
                        disabled={history.isFetching}
                        onClick={() => {
                            void history.refetch();
                        }}
                    >
                        Retry history
                    </Button>
                </div>
            ) : history.data?.runs.length ? (
                <RunHistoryTable
                    runs={history.data.runs}
                    schedules={schedules}
                    busy={busy}
                    cancel={cancel}
                    pending={pending}
                    isFirstLoad={isFirstLoad}
                />
            ) : (
                <p className="py-6 text-sm text-kumo-subtle">
                    {page > 1
                        ? "These older runs are no longer available."
                        : "No runs recorded yet."}
                </p>
            )}

            <nav
                aria-label="Job history pages"
                className="mt-4 flex flex-wrap items-center justify-between gap-3"
            >
                <span className="text-sm font-medium text-kumo-subtle">
                    Page {page}
                </span>

                <div className="flex gap-2">
                    <Button
                        variant="secondary"
                        disabled={page === 1 || history.isFetching}
                        onClick={newer}
                    >
                        <IconChevronLeft stroke={2} className="size-4" />
                        Newer runs
                    </Button>

                    <Button
                        variant="secondary"
                        disabled={
                            history.isFetching ||
                            !!history.error ||
                            !history.data?.nextCursor
                        }
                        onClick={() => {
                            if (history.data?.nextCursor)
                                older(history.data.nextCursor);
                        }}
                    >
                        Older runs
                        <IconChevronRight stroke={2} className="size-4" />
                    </Button>
                </div>
            </nav>
        </>
    );
}

export const RunHistoryTable = ({
    runs,
    schedules,
    busy,
    cancel,
    pending,
    isFirstLoad,
}: {
    runs: JobRun[];
    schedules: JobSchedule[];
    busy: boolean;
    cancel?: (run: JobRun) => void;
    pending?: boolean;
    isFirstLoad?: boolean;
}) => {
    // Runs that have yet to start are ordered by the time they were requested.
    const orderedRuns = runs
        .map((run) => ({
            run,
            orderTime:
                parseTemporal(run.started_at ?? run.requested_at)?.epochMs ??
                Number.MIN_SAFE_INTEGER,
        }))
        .sort((a, b) => {
            const runningOrder =
                Number(b.run.status === "running") -
                Number(a.run.status === "running");

            return runningOrder || b.orderTime - a.orderTime;
        });

    return (
        <div
            data-slot="table"
            className={cn(
                "mt-4 w-full rounded-xl border border-kumo-line bg-surface-secondary [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)]",
                isFirstLoad && "animate-pulse opacity-50",
            )}
            style={
                {
                    "--cols-wide":
                        "minmax(220px,100%) minmax(100px,300px) minmax(100px,220px) minmax(100px,220px) minmax(100px,220px) minmax(80px,120px)",
                    "--row-h": "3rem",
                    "--cols-narrow": "minmax(0,1fr) auto 44px",
                } as CSSProperties
            }
        >
            <div className="hidden w-full grid-cols-(--cols) items-center gap-3 px-6 py-3 text-base font-semibold text-kumo-subtle xl:grid xl:gap-6">
                <span className="-ml-1">Job name</span>
                <span>Status</span>
                <span>Trigger</span>
                <span>Started</span>
                <span>Finished</span>
                <span>Duration</span>
            </div>

            <div className="w-full rounded-lg border-t border-t-kumo-line bg-kumo-base">
                {orderedRuns.map(({ run: row }) => (
                    <JobHistoryRow
                        key={row.id}
                        schedules={schedules}
                        busy={busy}
                        run={row}
                        job={
                            schedules?.find(
                                (s) => s.id === row.job_id,
                            ) as JobSchedule
                        }
                        cancel={cancel}
                    />
                ))}
            </div>
        </div>
    );
};
