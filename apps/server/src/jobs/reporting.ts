import {
    safeErrorDetails,
    safeLogDetails,
} from "@repo/observability/log-record";

import { reportCoreFailure } from "../logging.js";

export type JobFailureReporter = (
    error: unknown,
    context: Record<string, unknown>,
) => void;

/** Bind a job run and its credentials to the existing bounded administrator log contract. */
export const createJobFailureReporter = (
    operation: string,
    run: Record<string, unknown>,
    credentials: readonly string[] = [],
): JobFailureReporter => {
    // Longer keys must be removed first when providers happen to share a credential prefix.
    const secrets = [...new Set(credentials.filter(Boolean))].sort(
        (left, right) => right.length - left.length,
    );

    return (error, context) => {
        reportCoreFailure(
            "jobs.failed",
            operation,
            undefined,
            safeLogDetails(
                {
                    ...safeErrorDetails(error, secrets),
                    context: { ...run, ...context },
                },
                secrets,
            ),
        );
    };
};
