import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Timestamp } from "@repo/design-system/components/time";

import {
    activeRun,
    type JobRun,
    type JobSchedule,
    jobCounts,
    jobRunError,
    jobStatus,
} from "@/lib/jobs/model";

export function JobHistory({
    runs,
    schedules,
    busy,
    cancel,
}: {
    runs: JobRun[];
    schedules: JobSchedule[];
    busy: boolean;
    cancel?: (run: JobRun) => void;
}) {
    return (
        <ol
            aria-label="Job run history"
            className="divide-y divide-kumo-line rounded-lg border border-kumo-line"
        >
            {runs.map((run) => (
                <li
                    key={run.id}
                    className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
                >
                    <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-medium">
                                {schedules.find((job) => job.id === run.job_id)
                                    ?.label ?? "Unavailable job"}
                            </h3>
                            <Badge
                                variant={
                                    run.status === "failed" ||
                                    run.status === "timed_out" ||
                                    run.status === "interrupted"
                                        ? "destructive"
                                        : "secondary"
                                }
                            >
                                {jobStatus(run.status)}
                            </Badge>
                            <span className="text-xs text-kumo-subtle">
                                {run.trigger === "manual"
                                    ? "Manual"
                                    : "Scheduled"}
                            </span>
                        </div>
                        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-kumo-subtle">
                            <div>
                                <dt className="inline">Requested </dt>
                                <dd className="inline">
                                    <Timestamp
                                        value={run.requested_at}
                                        preset="dateTimeSeconds"
                                    />
                                </dd>
                            </div>
                            {run.started_at && (
                                <div>
                                    <dt className="inline">Started </dt>
                                    <dd className="inline">
                                        <Timestamp
                                            value={run.started_at}
                                            preset="dateTimeSeconds"
                                        />
                                    </dd>
                                </div>
                            )}
                            {run.finished_at && (
                                <div>
                                    <dt className="inline">Finished </dt>
                                    <dd className="inline">
                                        <Timestamp
                                            value={run.finished_at}
                                            preset="dateTimeSeconds"
                                        />
                                    </dd>
                                </div>
                            )}
                        </dl>
                        {jobCounts(run) && (
                            <p className="text-sm">{jobCounts(run)}</p>
                        )}
                        {jobRunError(run.error_code) && (
                            <p className="text-sm text-kumo-subtle">
                                {jobRunError(run.error_code)}
                            </p>
                        )}
                        {run.cancel_requested_at && activeRun(run) && (
                            <p className="text-sm text-kumo-subtle">
                                Cancellation requested. Waiting for the current
                                work to stop.
                            </p>
                        )}
                    </div>
                    {cancel && activeRun(run) && !run.cancel_requested_at && (
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => cancel(run)}
                        >
                            Cancel run
                        </Button>
                    )}
                </li>
            ))}
        </ol>
    );
}
