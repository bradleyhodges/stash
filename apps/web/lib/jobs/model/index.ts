import type { DurableJobStore } from "@repo/database/jobs";
import { SettingsRequestError } from "../../notifications/settings-response";
import type { RawJobCounts } from "./counts";

export * from "./counts";
export { SCHEDULE_PRESETS as schedulePresets };

const MAX_CRON_LENGTH = 100;
const MAX_ZONE_LENGTH = 64;

export type JobsPage = Awaited<ReturnType<DurableJobStore["read"]>>;

export type JobSchedule = JobsPage["schedules"][number];

export type JobRun = JobsPage["runs"][number];

export type ScheduleDraft = Pick<
    JobSchedule,
    "enabled" | "schedule" | "timezone"
>;

const STATUS_LABELS = new Map([
    ["queued", "Queued"],
    ["running", "Running"],
    ["completed", "Completed"],
    ["deferred", "Deferred"],
    ["skipped", "Skipped"],
    ["busy", "Busy"],
    ["partial", "Partially completed"],
    ["failed", "Failed"],
    ["cancelled", "Cancelled"],
    ["timed_out", "Timed out"],
    ["interrupted", "Interrupted"],
]);

const RUN_ERRORS = new Map([
    ["provider_unavailable", "The provider was unavailable."],
    ["work_failed", "Some work could not be completed."],
    [
        "remote_archive_too_large",
        "The archive exceeds the Stash Pro storage limit. The local backup was saved.",
    ],
    [
        "remote_encryption_required",
        "The local backup was saved. Enable backup encryption to resume Stash Pro uploads.",
    ],
    [
        "pro_tls_failed",
        "The local backup was saved. Check this server's trusted certificates and TLS proxy settings before retrying the Pro upload.",
    ],
    ["lease_lost", "The run lost ownership before it finished."],
    ["runtime_stopped", "The server stopped before this run finished."],
    ["deadline_exceeded", "The run exceeded its time limit."],
]);

const SCHEDULE_PRESETS = [
    { label: "Daily at 9 am", value: "0 9 * * *" },
    { label: "Mondays at 9 am", value: "0 9 * * 1" },
    { label: "Monthly on the 1st at 9 am", value: "0 9 1 * *" },
];

/**
 * Maps a stored job status to the label shown in run history.
 *
 * @param status - The server's status for the run.
 * @param counts - Validated counters that clarify deferred results.
 *
 * @returns The display label for the run's outcome.
 */
export const jobStatus = (status: string, counts: RawJobCounts): string => {
    const resolved = STATUS_LABELS.get(status) ?? "Unknown status";
    if (resolved !== "Deferred" || !counts?.length) return resolved;

    // Show completion when deferred work also records successful work
    if (counts.some((count) => count.key === "succeeded" && count.count > 0))
        return "Completed";

    // Deferred work alone is complete for this run
    if (
        counts
            .filter((count) => count.key !== "deferred")
            .every((count) => count.count === 0)
    )
        return "Completed";

    if (counts.some((count) => count.key === "failed" && count.count > 0))
        return "Failed";

    return resolved;
};

export const jobRunError = (code: string | null): string | null =>
    code ? (RUN_ERRORS.get(code) ?? "This run needs attention.") : null;

export const activeRun = (run: JobRun): boolean =>
    run.status === "queued" || run.status === "running";

/** Never surface provider, proxy or transport error text in administrator feedback. */
export const jobRequestError = (error: unknown, fallback: string): string => {
    if (!(error instanceof SettingsRequestError)) return fallback;
    if (error.code === "csrf_invalid")
        return "Your security token expired. Reload this page before trying again.";
    if (error.code === "recovery_key_unavailable")
        return "The saved backup recovery key could not be read. Check the Backups settings.";
    if (error.status === 429)
        return "Too many settings changes. Try again shortly.";
    if (error.status === 409)
        return "The job changed or already has a queued run. Refresh and review its current state.";
    if (error.status === 400)
        return "Check the five-field schedule and timezone, then try again.";
    if (error.status === 404)
        return "This job or run is no longer available. Refresh to see the latest jobs.";

    return fallback;
};

/** The server validates cron grammar and computes the next occurrence in the selected zone. */
export const scheduleErrors = (
    draft: ScheduleDraft,
): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (
        draft.schedule.trim().split(/\s+/).length !== 5 ||
        draft.schedule.length > MAX_CRON_LENGTH
    )
        errors.schedule =
            "Enter five fields: minute, hour, day of month, month and day of week.";

    // Check that this runtime's Intl implementation supports the submitted time zone
    try {
        if (!draft.timezone.trim() || draft.timezone.length > MAX_ZONE_LENGTH)
            throw new Error();
        new Intl.DateTimeFormat("en", { timeZone: draft.timezone.trim() });
    } catch {
        errors.timezone =
            "Enter a valid timezone, such as UTC or Australia/Perth.";
    }

    return errors;
};
