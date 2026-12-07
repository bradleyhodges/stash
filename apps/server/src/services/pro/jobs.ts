import type { JobDefinition, JobResult } from "../../jobs/types.js";
import { safeError } from "./errors.js";

const PRO_JOB_TIMEOUT_MS = 45_000;
const PRO_JOB_TIME_ZONE = "UTC";
const ENTITLEMENT_CRON = "0 * * * *";
const HEARTBEAT_CRON = "* * * * *";

interface ProJobService {
    refreshEntitlement(signal?: AbortSignal): Promise<unknown>;
    heartbeat(signal?: AbortSignal): Promise<unknown>;
}

/**
 * Adapts Pro checks for integrations that use the database-backed job scheduler.
 *
 * @param service - The adapter that checks entitlements and sends heartbeats.
 *
 * @returns The job definitions, which skip unactivated instances.
 *
 * @remarks Use these jobs only when the independent Pro monitor is disabled.
 */
export const createProJobs = (service: ProJobService): JobDefinition[] => [
    defineJob(
        "pro-entitlements",
        "Pro license",
        "Check the instance license and report issues while retaining confirmed features.",
        ENTITLEMENT_CRON,
        (signal) => service.refreshEntitlement(signal),
    ),
    defineJob(
        "pro-heartbeat",
        "Pro heartbeat",
        "Report instance health to the Pro uptime service.",
        HEARTBEAT_CRON,
        (signal) => service.heartbeat(signal),
    ),
];

/** Maps service outcomes to the scheduler's durable results and isolated job group. */
const defineJob = (
    id: string,
    label: string,
    description: string,
    schedule: string,
    task: (signal: AbortSignal) => Promise<unknown>,
): JobDefinition => ({
    id,
    label,
    description,
    schedule,
    timezone: PRO_JOB_TIME_ZONE,
    group: id,
    timeoutMs: PRO_JOB_TIMEOUT_MS,
    run: async ({ signal }): Promise<JobResult> => {
        try {
            await task(signal);

            return {
                status: "completed",
                counts: { processed: 1, succeeded: 1 },
            };
        } catch (raw) {
            // Preserve cancellation and let the scheduler distinguish blocked and retryable work
            const error = safeError(raw);
            if (signal.aborted) throw error;
            if (error.code === "not_activated")
                return { status: "skipped", counts: { skipped: 1 } };
            if (error.code === "busy") return { status: "busy" };
            if (error.retryable)
                return {
                    status: "deferred",
                    counts: { deferred: 1 },
                    errorCode: "provider_unavailable",
                };

            return {
                status: "failed",
                counts: { failed: 1 },
                errorCode: "work_failed",
            };
        }
    },
});
