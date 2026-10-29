import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Timestamp } from "@repo/design-system/components/time";
import Link from "next/link";

import type { JobSchedule } from "@/lib/jobs/model";

export function JobSchedules({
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
}) {
    if (!schedules.length)
        return (
            <p className="py-6 text-sm text-kumo-subtle">
                No jobs are registered on this server.
            </p>
        );

    return (
        <ul
            aria-label="Job schedules"
            className="mt-6 divide-y divide-kumo-line"
        >
            {schedules.map((schedule) => (
                <li
                    key={schedule.id}
                    className="flex min-w-0 flex-col justify-between gap-4 py-6 sm:flex-row"
                >
                    <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-medium">
                                {schedule.label}
                            </h2>
                            <Badge variant="secondary">
                                {schedule.enabled
                                    ? "Scheduled"
                                    : "Schedule off"}
                            </Badge>
                        </div>
                        <p className="max-w-3xl text-sm text-kumo-subtle">
                            {schedule.description}
                        </p>
                        <p className="text-sm wrap-break-word">
                            <code className="font-mono">
                                {schedule.schedule}
                            </code>
                            <span className="text-kumo-subtle">
                                {" "}
                                · {schedule.timezone}
                            </span>
                        </p>
                        <p className="text-xs text-kumo-subtle">
                            {schedule.enabled ? (
                                <>
                                    Next scheduled:{" "}
                                    <Timestamp
                                        value={schedule.next_run_at}
                                        preset="dateTime"
                                    />
                                </>
                            ) : (
                                "No automatic runs while scheduling is off."
                            )}
                        </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-start gap-2">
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
                                    variant="secondary"
                                    aria-label={`Run ${schedule.label} now`}
                                    disabled={busy || unconfirmed}
                                    onClick={() => run(schedule.id)}
                                >
                                    Run now
                                </Button>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    aria-label={`Edit ${schedule.label} schedule`}
                                    disabled={busy}
                                    onClick={() => edit(schedule.id)}
                                >
                                    Edit schedule
                                </Button>
                            </>
                        )}
                    </div>
                </li>
            ))}
        </ul>
    );
}
