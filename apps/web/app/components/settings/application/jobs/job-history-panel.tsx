import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";

import type { useJobs } from "@/lib/jobs/client";
import {
    type JobRun,
    type JobSchedule,
    jobRequestError,
} from "@/lib/jobs/model";

import { ConfigSubsectionHeader } from "../config-section";
import { JobHistory } from "./job-history";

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
    return (
        <>
            <ConfigSubsectionHeader title="Run history" />
            <p className="mb-4 text-sm text-kumo-subtle">
                Latest 25 runs per page, retained for 90 days. Cancellation asks
                active work to stop; completed changes and sent messages cannot
                be undone.
            </p>
            {history.isPending ? (
                <p role="status" className="flex items-center gap-2 py-6">
                    <Spinner className="size-4" />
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
                <JobHistory
                    runs={history.data.runs}
                    schedules={schedules}
                    busy={busy}
                    cancel={cancel}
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
                <span className="text-sm text-kumo-subtle">
                    Page {page}
                    {page === 1 && " · Latest runs"}
                </span>
                <div className="flex gap-2">
                    <Button
                        variant="secondary"
                        disabled={page === 1 || history.isFetching}
                        onClick={newer}
                    >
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
                    </Button>
                </div>
            </nav>
        </>
    );
}
