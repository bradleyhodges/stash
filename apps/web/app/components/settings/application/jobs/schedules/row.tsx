import dayjs from "@repo/dayjs";
import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Timestamp } from "@repo/design-system/components/time";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { IconChevronsRight, IconSettings } from "@tabler/icons-react";
import cronstrue from "cronstrue";
import Link from "next/link";
import type { ReactElement } from "react";
import type { JobSchedule } from "@/lib/jobs/model";

export const JobSchedulesRow = ({
    schedule,
    busy,
    unconfirmed,
    run,
    edit,
}: {
    schedule: JobSchedule;
    busy: boolean;
    unconfirmed: boolean;
    run: (jobId: string) => void;
    edit: (jobId: string) => void;
}): ReactElement => {
    const nextRunAt = dayjs(schedule.next_run_at);
    const nextRunWithinNextDay = nextRunAt.isBefore(dayjs().add(1, "day"));

    return (
        <div
            id={`schedule-${schedule.id}`}
            className="group text-body target:bg-info-soft grid min-h-(--row-h,3rem) scroll-mt-6 grid-cols-(--cols) items-center gap-x-2 gap-y-1 border-b border-b-kumo-line/60 px-5 py-4 text-base transition-colors last:border-0 focus-within:bg-primary/5 hover:bg-primary/5 xl:gap-6"
        >
            <span
                className="col-start-1 row-start-1 xl:col-start-auto xl:row-start-auto xl:text-base"
                data-slot="job-name-cell"
            >
                <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{schedule.label}</span>

                    {!schedule.enabled && (
                        <Badge variant="destructive">Schedule off</Badge>
                    )}
                </div>

                <p className="max-w-3xl text-xs text-kumo-subtle">
                    {schedule.description}
                </p>
            </span>

            <span
                className="col-start-1 row-start-2 flex flex-col gap-0.5 xl:col-start-auto xl:row-start-auto xl:text-base"
                data-slot="schedule-cell"
            >
                {schedule.schedule && (
                    <>
                        <code
                            className={cn(font.GeistMono.className, "text-sm")}
                        >
                            {schedule.schedule}
                        </code>

                        <span
                            className="truncate text-xs text-kumo-subtle"
                            title={cronstrue.toString(schedule.schedule)}
                        >
                            {cronstrue.toString(schedule.schedule)}
                        </span>
                    </>
                )}
            </span>

            <span
                className="col-start-1 row-start-3 text-sm xl:col-start-auto xl:row-start-auto"
                data-slot="next-run-cell"
            >
                {schedule.enabled ? (
                    nextRunWithinNextDay ? (
                        <Timestamp value={schedule.next_run_at}>
                            {dayjs(schedule.next_run_at).fromNow()}
                        </Timestamp>
                    ) : (
                        <Timestamp
                            value={schedule.next_run_at}
                            preset="dateTime"
                        />
                    )
                ) : (
                    <span className="text-sm text-kumo-subtle">
                        No automatic runs while scheduling is off.
                    </span>
                )}
            </span>

            <span
                className="col-start-3 row-span-4 row-start-1 flex flex-row justify-end gap-1 xl:col-start-auto xl:row-span-1 xl:row-start-auto"
                data-slot="actions-cell"
            >
                {schedule.id === "backups" ? (
                    <Link
                        href="/settings/application#backups"
                        className="text-sm text-primary underline underline-offset-4"
                    >
                        Manage backups
                    </Link>
                ) : (
                    <>
                        <Button
                            type="button"
                            variant="ghost"
                            aria-label={`Run ${schedule.label} now`}
                            disabled={busy || unconfirmed}
                            onClick={() => run(schedule.id)}
                            className="group/button overflow-hidden border! border-transparent bg-kumo-muted/40 hover:border-kumo-line! hover:bg-white"
                        >
                            <IconChevronsRight stroke={2} className="size-5" />

                            <span className="-mr-[56px] w-[52px] text-sm opacity-0 transition-all duration-200 group-hover/button:mr-0 group-hover/button:opacity-100">
                                Run now
                            </span>
                        </Button>

                        <Button
                            type="button"
                            variant="secondary"
                            aria-label={`Edit ${schedule.label} schedule`}
                            disabled={busy}
                            onClick={() => edit(schedule.id)}
                            className="group/button"
                        >
                            <IconSettings stroke={2} className="size-4.5" />

                            <span className="sr-only">Manage</span>
                        </Button>
                    </>
                )}
            </span>
        </div>
    );
};
