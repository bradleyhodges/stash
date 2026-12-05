import { Dialog, DialogContent } from "@repo/design-system/components/dialog";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Timestamp } from "@repo/design-system/components/time";
import type { JobCommand } from "@repo/shared/jobs/schema";
import Link from "next/link";
import { type ReactElement, useRef, useState } from "react";
import type { useJobs } from "@/lib/jobs/client";
import { type JobSchedule, jobRequestError } from "@/lib/jobs/model";
import { SettingsRequestError } from "@/lib/notifications/settings-response";
import { ConfigSubsectionHeader } from "../config-section";
import { RunHistoryTable } from "../jobs/history";
import { JobScheduleDialog } from "../jobs/schedules/dialog";

type BackupJobControlsProps = {
    query: ReturnType<typeof useJobs>;
    keyReady: boolean;
    keyUnavailable: boolean;
    dirty: boolean;
    busy: boolean;
    command: (input: JobCommand) => Promise<unknown>;
};

export const BackupJobControls = ({
    query,
    keyReady,
    keyUnavailable,
    dirty,
    busy,
    command,
}: BackupJobControlsProps): ReactElement => {
    const [editing, setEditing] = useState(false);
    const [retryId, setRetryId] = useState<string | null>(null);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const inFlight = useRef(false);

    const job = query.data?.schedules.find(
        (schedule: JobSchedule) => schedule.id === "backups",
    );
    const disabled = busy || dirty;

    /** Queues a manual backup and preserves its request ID if the outcome is uncertain. */
    const createBackup = async (): Promise<void> => {
        if (inFlight.current || disabled || !keyReady || !job) return;

        // Lock immediately so a second click cannot queue another run before React updates
        inFlight.current = true;
        setError("");
        setMessage("");
        const requestId = retryId ?? crypto.randomUUID();

        try {
            await command({ action: "run", jobId: "backups", requestId });
            setRetryId(null);
            setMessage("Backup queued. Follow its progress below or in Jobs.");
        } catch (cause) {
            // Reuse the ID unless the server explicitly rejected the request
            const rejected =
                cause instanceof SettingsRequestError &&
                cause.status >= 400 &&
                cause.status < 500;

            setRetryId(rejected ? null : requestId);
            setError(
                jobRequestError(
                    cause,
                    "The backup request could not be confirmed. Retry safely using the same request.",
                ),
            );
        } finally {
            inFlight.current = false;
        }
    };

    /**
     * Reloads the backup job for the schedule editor after a stale revision.
     *
     * @returns The latest backup schedule and its revision.
     *
     * @throws If the job list cannot be refreshed or no longer contains the backup schedule.
     */
    const reloadSchedule = async (): Promise<JobSchedule> => {
        const result = await query.refetch();
        if (result.error) throw result.error;

        const latest = result.data?.schedules.find(
            (schedule: JobSchedule) => schedule.id === "backups",
        );
        if (!latest) throw new Error("Backup job unavailable");

        return latest;
    };

    return (
        <>
            <ConfigSubsectionHeader title="Create and schedule" />

            <BackupScheduleSummary
                query={query}
                job={job}
                needsKeyConfirmation={!keyReady && !keyUnavailable}
                dirty={dirty}
            />

            <div className="flex flex-wrap gap-2">
                <Button
                    variant="primary"
                    disabled={disabled || !keyReady || !job}
                    onClick={createBackup}
                >
                    {retryId ? "Retry backup request" : "Create backup"}
                </Button>

                <Button
                    variant="secondary"
                    disabled={disabled || !job}
                    onClick={() => setEditing(true)}
                >
                    Edit backup schedule
                </Button>
            </div>

            {error && (
                <p
                    role="alert"
                    className="mt-3 text-sm text-red-700 dark:text-red-400"
                >
                    {error}
                </p>
            )}

            {message && (
                <p role="status" className="mt-3 text-sm text-primary">
                    {message}
                </p>
            )}

            <ConfigSubsectionHeader title="Recent backup runs" />

            {query.data?.runs.length ? (
                <RunHistoryTable
                    runs={query.data.runs.slice(0, 5)}
                    schedules={query.data.schedules}
                    busy={busy}
                />
            ) : (
                <p className="py-4 text-sm text-kumo-subtle">
                    No backup runs recorded yet.
                </p>
            )}

            <Link
                href="/settings/application#jobs"
                className="mt-3 inline-block text-sm text-primary underline underline-offset-4"
            >
                View all jobs and cancel queued or running work
            </Link>

            <Dialog
                open={editing && !!job}
                onOpenChange={(open: boolean) => {
                    if (!busy) setEditing(open);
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
                            canEnable={keyReady}
                            save={command}
                            close={() => setEditing(false)}
                            reload={reloadSchedule}
                        />
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
};

type BackupScheduleSummaryProps = {
    query: ReturnType<typeof useJobs>;
    job: JobSchedule | undefined;
    needsKeyConfirmation: boolean;
    dirty: boolean;
};

const BackupScheduleSummary = ({
    query,
    job,
    needsKeyConfirmation,
    dirty,
}: BackupScheduleSummaryProps): ReactElement => {
    return (
        <>
            {needsKeyConfirmation && (
                <p className="mb-3 text-sm text-kumo-subtle">
                    Download or confirm your recovery key before creating an
                    encrypted backup or enabling its schedule.
                </p>
            )}

            {dirty && (
                <p className="mb-3 text-sm text-kumo-subtle">
                    Save backup settings before creating a backup or editing its
                    schedule.
                </p>
            )}

            {query.error && (
                <p role="alert" className="mb-3 text-sm">
                    The backup schedule and progress could not be refreshed.{" "}
                    <Button
                        variant="secondary"
                        disabled={query.isFetching}
                        onClick={() => {
                            void query.refetch();
                        }}
                    >
                        Retry schedule
                    </Button>
                </p>
            )}

            {job ? (
                <p className="mb-3 text-sm text-kumo-subtle">
                    {job.enabled ? (
                        <>
                            Scheduled: <code>{job.schedule}</code> ·{" "}
                            {job.timezone}. Next:{" "}
                            <Timestamp
                                value={job.next_run_at}
                                preset="dateTime"
                            />
                        </>
                    ) : (
                        <>
                            Automatic backups are off. Saved schedule:{" "}
                            <code>{job.schedule}</code> · {job.timezone}.
                        </>
                    )}
                </p>
            ) : (
                <p className="mb-3 text-sm text-kumo-subtle">
                    {query.isPending
                        ? "Loading backup schedule…"
                        : "The backup job is not registered on this server."}
                </p>
            )}
        </>
    );
};
