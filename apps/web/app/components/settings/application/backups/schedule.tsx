import dayjs from "@repo/dayjs";
import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/button";
import { Dialog, DialogContent } from "@repo/design-system/components/dialog";
import { LayerCard } from "@repo/design-system/components/layer-card";
import { Timestamp } from "@repo/design-system/components/time";
import { cn } from "@repo/design-system/lib/utils";
import type { JobCommand } from "@repo/shared/jobs/schema";
import {
    IconBolt,
    IconCheck,
    IconClockSpark,
    IconCrane,
    IconPencil,
    IconRefresh,
} from "@tabler/icons-react";
import cronstrue from "cronstrue";
import { type ReactElement, useRef, useState } from "react";
import type { useJobs } from "@/lib/jobs/client";
import { type JobSchedule, jobRequestError } from "@/lib/jobs/model";
import { SettingsRequestError } from "@/lib/notifications/settings-response";
import { randomUUID } from "@/lib/random-uuid";
import { JobScheduleDialog } from "../jobs/schedules/dialog";

type BackupScheduleSummaryProps = {
    query: ReturnType<typeof useJobs>;
    keyReady: boolean;
    dirty: boolean;
    busy: boolean;
    command: (input: JobCommand) => Promise<unknown>;
};

export const BackupScheduleSummary = ({
    query,
    keyReady,
    dirty,
    busy,
    command,
}: BackupScheduleSummaryProps): ReactElement => {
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
        if (inFlight.current || disabled || !job || !keyReady) return;

        // Lock immediately so a second click cannot queue another run before React updates
        inFlight.current = true;
        setError("");
        setMessage("");
        const requestId = retryId ?? randomUUID();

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
            <LayerCard>
                <LayerCard.Secondary icon={IconClockSpark} className="w-full">
                    <span className="flex w-full flex-1 grow items-center justify-between gap-4">
                        <span>Backup schedule</span>

                        <Badge
                            className={cn(
                                job?.enabled
                                    ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300"
                                    : "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300",
                            )}
                        >
                            {job?.enabled ? (
                                <>
                                    <IconCheck stroke={3} className="size-3" />
                                    Automatic
                                </>
                            ) : (
                                "Manual"
                            )}
                        </Badge>
                    </span>
                </LayerCard.Secondary>

                <LayerCard.Primary className="p-4">
                    {dirty && (
                        <p className="mb-3 text-sm text-kumo-subtle">
                            Save backup settings before creating a backup or
                            editing its schedule.
                        </p>
                    )}

                    {query.error && (
                        <p role="alert" className="mb-3 text-sm">
                            The backup schedule and progress could not be
                            refreshed.{" "}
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
                                <span className="flex items-start gap-2">
                                    <IconCrane
                                        stroke={2}
                                        className="inline-flex size-5"
                                    />
                                    <span>
                                        Runs{" "}
                                        {cronstrue
                                            .toString(job.schedule, {
                                                verbose: true,
                                            })
                                            ?.toLowerCase()}
                                        . Next run{" "}
                                        <Timestamp value={job.next_run_at}>
                                            {dayjs(job.next_run_at).fromNow()}
                                        </Timestamp>
                                        .
                                    </span>
                                </span>
                            ) : (
                                <>
                                    Automatic backups are off. Saved schedule:{" "}
                                    <code>{job.schedule}</code> · {job.timezone}
                                    .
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

                    {!keyReady && (
                        <p className="mb-3 text-sm text-kumo-subtle">
                            Confirm that you have saved your recovery key to
                            start an encrypted backup.
                        </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="primary"
                            disabled={editing || disabled || !job || !keyReady}
                            onClick={createBackup}
                            icon={retryId ? IconRefresh : IconBolt}
                        >
                            {retryId ? "Retry backup request" : "Backup now"}
                        </Button>

                        <Button
                            variant="secondary"
                            disabled={disabled || !job}
                            onClick={() => setEditing(true)}
                            className="grow items-center justify-center"
                            icon={IconPencil}
                        >
                            Edit schedule
                        </Button>
                    </div>
                </LayerCard.Primary>
            </LayerCard>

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
