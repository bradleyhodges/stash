import type { CSSProperties, ReactElement } from "react";
import type { JobSchedule } from "@/lib/jobs/model";
import { JobSchedulesRow } from "./row";

export const JobSchedules = ({
    schedules,
    busy,
    unconfirmed,
    run,
    edit,
}: {
    schedules: JobSchedule[];
    busy: boolean;
    unconfirmed: boolean;
    run: (jobId: string) => void;
    edit: (jobId: string) => void;
}): ReactElement => {
    if (!schedules.length)
        return (
            <p className="py-6 text-sm text-kumo-subtle">
                No jobs are registered on this server.
            </p>
        );

    return (
        <div
            data-slot="table"
            className="mt-4 w-full rounded-xl border border-kumo-line bg-surface-secondary [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)]"
            style={
                {
                    "--cols-wide":
                        "minmax(220px,100%) minmax(100px,300px) minmax(100px,220px) 200px",
                    "--row-h": "3rem",
                    "--cols-narrow": "minmax(0,1fr) auto 44px",
                } as CSSProperties
            }
        >
            <div className="hidden w-full grid-cols-(--cols) items-center gap-3 px-6 py-3 text-base font-semibold text-kumo-subtle xl:grid xl:gap-6">
                <span className="-ml-1">Job name</span>

                <span>Schedule</span>

                <span>Next run</span>

                <span className="sr-only">Actions</span>
            </div>

            <div className="w-full rounded-lg border-t border-t-kumo-line bg-kumo-base">
                {schedules.map((row) => (
                    <JobSchedulesRow
                        key={row.id}
                        schedule={row}
                        busy={busy}
                        unconfirmed={unconfirmed}
                        run={run}
                        edit={edit}
                    />
                ))}
            </div>
        </div>
    );
};
