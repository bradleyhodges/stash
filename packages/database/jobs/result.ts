import { type JobCompletion, type JobResult, jobCountKeys } from "./types";

/** Persist only bounded aggregate counters; provider text, identifiers and URLs never enter history. */
export function sanitizeJobResult(result: JobResult): JobCompletion {
    const counts: JobCompletion["counts"] = {};
    for (const key of jobCountKeys) {
        const count = result.counts?.[key];
        if (
            typeof count === "number" &&
            Number.isSafeInteger(count) &&
            count >= 0
        )
            counts[key] = Math.min(count, 1_000_000_000);
    }
    const outcomes = [
        "completed",
        "deferred",
        "skipped",
        "busy",
        "partial",
        "failed",
    ];
    let status: JobCompletion["status"] = outcomes.includes(result.status)
        ? result.status
        : "failed";
    if ((counts.failed ?? 0) > 0 || (counts.uncertain ?? 0) > 0)
        status =
            (counts.succeeded ?? counts.sent ?? 0) > 0 ? "partial" : "failed";
    const errorCode =
        result.errorCode === "provider_unavailable" ||
        result.errorCode === "work_failed"
            ? result.errorCode
            : undefined;

    return { status, counts, ...(errorCode ? { errorCode } : {}) };
}
