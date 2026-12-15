"use client";

import { Button } from "@repo/design-system/components/button";
import { Dialog, DialogContent } from "@repo/design-system/components/dialog";
import { Spinner } from "@repo/design-system/components/spinner";
import { cn } from "@repo/design-system/lib/utils";
import type { JobCommand } from "@repo/shared/jobs/schema";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactElement, useEffect, useRef, useState } from "react";
import { jobsQueryKey, useJobCommand, useJobs } from "@/lib/jobs/client";
import { jobRequestError } from "@/lib/jobs/model";
import {
    SettingsRequestError,
    settingsAccessDenied,
} from "@/lib/notifications/settings-response";
import { randomUUID } from "@/lib/random-uuid";
import styles from "../../../wealth/shared/workspace-motion.module.css";
import {
    ConfigSectionContent,
    ConfigSubsectionHeader,
} from "../config-section";
import { JobHistoryPanel } from "./history";
import { JobSchedules } from "./schedules";
import { JobScheduleDialog } from "./schedules/dialog";

/** Coordinates configured jobs, paginated history and retriable administrator commands. */
export const JobsPanel = (): ReactElement => {
    const client = useQueryClient();
    const [denied, setDenied] = useState(false);
    const [cursors, setCursors] = useState<string[]>([]);
    const [editing, setEditing] = useState<string | null>(null);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [retryCommand, setRetryCommand] = useState<JobCommand | null>(null);
    const inFlight = useRef(false);
    const latest = useJobs(null, !denied);
    const cursor = cursors.at(-1) ?? null;
    const older = useJobs(cursor, !denied && cursor !== null);
    const history = cursor ? older : latest;
    const mutation = useJobCommand();
    const accessLost =
        denied ||
        [latest.error, older.error, mutation.error].some(settingsAccessDenied);
    const busy = mutation.isPending;
    const job = latest.data?.schedules.find((item) => item.id === editing);

    useEffect(() => {
        if (!accessLost) return;
        setDenied(true);
        setEditing(null);
        setRetryCommand(null);
        client.removeQueries({ queryKey: jobsQueryKey });
    }, [accessLost, client]);
    // Leaving settings also clears protected history, including inactive pagination caches
    useEffect(
        () => () => client.removeQueries({ queryKey: jobsQueryKey }),
        [client],
    );

    /**
     * Submits a run or cancellation and retains the original command when the outcome is uncertain.
     *
     * @param input - The idempotent job command to submit.
     */
    const command = async (input: JobCommand): Promise<void> => {
        if (inFlight.current) return;
        inFlight.current = true;
        setMessage("");
        setError("");
        try {
            await mutation.mutateAsync(input);
            setRetryCommand(null);
            setMessage(
                input.action === "run"
                    ? "Run queued. It will start when its job group is available."
                    : "Cancellation requested. Work already completed cannot be undone.",
            );
        } catch (cause) {
            setRetryCommand(
                cause instanceof SettingsRequestError &&
                    cause.status >= 400 &&
                    cause.status < 500
                    ? null
                    : input,
            );
            if (cause instanceof SettingsRequestError && cause.status === 409)
                void latest.refetch();
            setError(
                jobRequestError(
                    cause,
                    "We could not confirm this command. Retry safely using the same request.",
                ),
            );
        } finally {
            inFlight.current = false;
        }
    };

    /** Refreshes current jobs and the older history page when one is visible. */
    const refresh = (): void => {
        void latest.refetch();
        if (cursor) void older.refetch();
    };

    if (accessLost)
        return (
            <p role="alert" className="text-sm">
                Your administrator access is no longer available. Reload the
                page to continue.
            </p>
        );
    if (latest.isPending && !latest.data)
        return (
            <p
                role="status"
                className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-xl border border-kumo-line p-6 py-6 font-semibold text-kumo-subtle"
            >
                <Spinner className="size-4 text-primary" />
                Loading jobs…
            </p>
        );
    if (!latest.data)
        return (
            <div role="alert" className="space-y-3">
                <p>
                    {jobRequestError(
                        latest.error,
                        "Jobs could not be loaded. Try again.",
                    )}
                </p>

                <Button
                    variant="secondary"
                    disabled={latest.isFetching}
                    onClick={refresh}
                >
                    Try again
                </Button>
            </div>
        );

    return (
        <div
            className={cn("mt-0! space-y-4 p-0!", styles.section)}
            data-slot="panel"
        >
            <ConfigSectionContent>
                {/* <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className="max-w-3xl text-sm text-kumo-subtle">
                        Manual runs work even when scheduling is off.
                        Integration settings and provider limits still apply.
                    </p>

                    <Button
                        variant="secondary"
                        disabled={latest.isFetching || history.isFetching}
                        onClick={refresh}
                    >
                        Refresh jobs
                    </Button>
                </div> */}

                <ConfigSubsectionHeader title="Configured jobs" />

                {latest.error && (
                    <p role="alert" className="mt-3 text-sm">
                        {jobRequestError(
                            latest.error,
                            "The latest update could not be loaded. Showing the last loaded jobs; refresh to try again.",
                        )}
                    </p>
                )}

                {error && (
                    <div
                        role="alert"
                        className="mt-3 flex flex-wrap items-center gap-3"
                    >
                        <p className="text-sm text-red-700 dark:text-red-400">
                            {error}
                        </p>

                        {retryCommand && (
                            <Button
                                variant="secondary"
                                disabled={busy}
                                onClick={() => command(retryCommand)}
                            >
                                Retry command
                            </Button>
                        )}
                    </div>
                )}

                {message && (
                    <p role="status" className="mt-3 text-sm text-primary">
                        {message}
                    </p>
                )}

                <JobSchedules
                    schedules={latest.data.schedules}
                    busy={busy}
                    unconfirmed={!!retryCommand}
                    run={(jobId) => {
                        void command({
                            action: "run",
                            jobId,
                            requestId: randomUUID(),
                        });
                    }}
                    edit={setEditing}
                />

                <JobHistoryPanel
                    history={history}
                    schedules={latest.data.schedules}
                    page={cursors.length + 1}
                    busy={busy || !!retryCommand}
                    cancel={(run) => {
                        void command({
                            action: "cancel",
                            runId: run.id,
                            requestId: randomUUID(),
                        });
                    }}
                    newer={() =>
                        setCursors((previous) => previous.slice(0, -1))
                    }
                    older={(next) =>
                        setCursors((previous) => [...previous, next])
                    }
                />
            </ConfigSectionContent>

            <Dialog
                open={!!job}
                onOpenChange={(open) => {
                    if (!open && !busy) setEditing(null);
                }}
            >
                <DialogContent
                    showCloseButton={!busy}
                    className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
                >
                    {job && (
                        <JobScheduleDialog
                            key={job.id}
                            job={job}
                            busy={busy}
                            save={async (input) => {
                                await mutation.mutateAsync(input);
                                setMessage("Schedule saved.");
                            }}
                            reload={async () => {
                                const result = await latest.refetch();
                                if (result.error) throw result.error;
                                const updated = result.data?.schedules.find(
                                    (item) => item.id === job.id,
                                );
                                if (!updated)
                                    throw new Error("Job unavailable");

                                return updated;
                            }}
                            close={() => setEditing(null)}
                        />
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
};
