import type { DurableJobStore } from "@repo/database/jobs";
import { SettingsRequestError } from "../../notifications/settings-response";
import type { RawJobCounts } from "./jobCounts";

export type JobsPage = Awaited<ReturnType<DurableJobStore["read"]>>;
export type JobSchedule = JobsPage["schedules"][number];
export type JobRun = JobsPage["runs"][number];
export type ScheduleDraft = Pick<
    JobSchedule,
    "enabled" | "schedule" | "timezone"
>;
export * from "./jobCounts";

const statuses = new Map([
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
const errors = new Map([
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
        "The local backup was saved. Check this server’s trusted certificates and TLS proxy settings before retrying the Pro upload.",
    ],
    ["lease_lost", "The run lost ownership before it finished."],
    ["runtime_stopped", "The server stopped before this run finished."],
    ["deadline_exceeded", "The run exceeded its time limit."],
]);
export const schedulePresets = [
    { label: "Daily at 9 am", value: "0 9 * * *" },
    { label: "Mondays at 9 am", value: "0 9 * * 1" },
    { label: "Monthly on the 1st at 9 am", value: "0 9 1 * *" },
];
export function jobStatus(status: string, counts: RawJobCounts) {
    const resolved = statuses.get(status) ?? "Unknown status";

    // If the status is resolving as "Deferred", but actually has both successful and deferred counts, return it as "Partially completed"
    if (
        resolved === "Deferred" &&
        counts?.length > 0 &&
        counts.some((count) => count.key === "succeeded" && count.count > 0)
    )
        return "Completed";

    // If the status is resolving as "Deferred", but no work completed at all, and there are no failures, then return it as "Completed"
    if (
        resolved === "Deferred" &&
        counts?.length > 0 &&
        counts
            .filter((count) => count.key !== "deferred")
            .every((count) => count.count === 0)
    )
        return "Completed";

    // If the status is resolving as "Deferred", but no work completed at all, and there are failures, then return it as "Failed"
    if (
        resolved === "Deferred" &&
        counts?.length > 0 &&
        counts.some((count) => count.key === "failed" && count.count > 0)
    )
        return "Failed";

    // Otherwise, return the resolved status.
    return statuses.get(status) ?? "Unknown status";
}
export function jobRunError(code: string | null) {
    return code ? (errors.get(code) ?? "This run needs attention.") : null;
}
export function activeRun(run: JobRun) {
    return run.status === "queued" || run.status === "running";
}

/** Never surface provider, proxy or transport error text in administrator feedback. */
export function jobRequestError(error: unknown, fallback: string) {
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
}

/** The server validates cron grammar and computes the next occurrence in the selected zone. */
export function scheduleErrors(draft: ScheduleDraft) {
    const errors: Record<string, string> = {};
    if (
        draft.schedule.trim().split(/\s+/).length !== 5 ||
        draft.schedule.length > 100
    )
        errors.schedule =
            "Enter five fields: minute, hour, day of month, month and day of week.";
    try {
        if (!draft.timezone.trim() || draft.timezone.length > 64)
            throw new Error();
        new Intl.DateTimeFormat("en", { timeZone: draft.timezone.trim() });
    } catch {
        errors.timezone =
            "Enter a valid timezone, such as UTC or Australia/Perth.";
    }

    return errors;
}
