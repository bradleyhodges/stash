import {
    safeErrorDetails,
    safeLogDetails,
} from "@repo/observability/log-record";
import { reportCoreFailure } from "../logging.js";
import { captureCoreIssue } from "../reporting.js";

export type JobFailureReporter = (
    error: unknown,
    context: Record<string, unknown>,
) => void;

/**
 * Create an administrator-facing failure reporter for one job run.
 *
 * @param operation - The source operation used to group diagnostics.
 * @param run - Stable diagnostic context for this invocation.
 * @param credentials - Nonempty provider secrets to redact from diagnostics.
 *
 * @returns A reporter that adds per-failure context under the core logging limits.
 */
export const createJobFailureReporter = (
    operation: string,
    run: Record<string, unknown>,
    credentials: readonly string[] = [],
): JobFailureReporter => {
    // Redact longer secrets first when credentials share a prefix
    const secrets = [...new Set(credentials.filter(Boolean))].sort(
        (left, right) => right.length - left.length,
    );

    return (error, context) => {
        captureCoreIssue(error);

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
