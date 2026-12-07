import {
    type JobCompletion,
    type JobResult,
    jobCountKeys,
    jobResultErrorCodes,
} from "./types";

const MAX_JOB_COUNT = 1_000_000_000;

const JOB_OUTCOMES = [
    "completed",
    "deferred",
    "skipped",
    "busy",
    "partial",
    "failed",
];

/** Shapes the bounded outcome, counters and error code for durable job history. */
export const sanitizeJobResult = (result: JobResult): JobCompletion => {
    const counts: JobCompletion["counts"] = {};
    for (const key of jobCountKeys) {
        const count = result.counts?.[key];
        if (
            typeof count === "number" &&
            Number.isSafeInteger(count) &&
            count >= 0
        )
            counts[key] = Math.min(count, MAX_JOB_COUNT);
    }

    // Failed or uncertain work takes precedence over the runner's reported status
    let status: JobCompletion["status"] = JOB_OUTCOMES.includes(result.status)
        ? result.status
        : "failed";
    if ((counts.failed ?? 0) > 0 || (counts.uncertain ?? 0) > 0)
        status =
            (counts.succeeded ?? counts.sent ?? 0) > 0 ? "partial" : "failed";
    const { errorCode } = result;

    return {
        status,
        counts,
        ...(errorCode && jobResultErrorCodes.includes(errorCode)
            ? { errorCode }
            : {}),
    };
};
