import type { JobCommand } from "@repo/shared/jobs/schema";
import Link from "next/link";
import type { ReactElement } from "react";
import type { useJobs } from "@/lib/jobs/client";
import { ConfigSubsectionHeader } from "../config-section";
import { RunHistoryTable } from "../jobs/history";

type BackupJobControlsProps = {
    query: ReturnType<typeof useJobs>;
    keyReady: boolean;
    keyUnavailable: boolean;
    dirty: boolean;
    busy: boolean;
    command: (input: JobCommand) => Promise<unknown>;
};

/**
 * Coordinates manual runs, retries and schedule editing around the saved backup
 * configuration.
 *
 * @param props - The current schedule query, recovery status, unsaved state and backup
 *   command.
 */
export const BackupJobControls = ({
    query,
    busy,
}: BackupJobControlsProps): ReactElement => {
    return (
        <>
            <ConfigSubsectionHeader
                title="Recent backup runs"
                className="mt-0"
            />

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
        </>
    );
};
