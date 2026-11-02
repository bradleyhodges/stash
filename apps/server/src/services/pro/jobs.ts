import type { JobDefinition, JobResult } from "../../jobs/types.js";
import { safeError } from "./errors.js";

interface ProJobService {
    refreshEntitlement(signal?: AbortSignal): Promise<unknown>;
    heartbeat(signal?: AbortSignal): Promise<unknown>;
}

/** Registered by the core job runtime after migrations; unactivated instances skip. */
export function createProJobs(service: ProJobService): JobDefinition[] {
    function define(
        id: string,
        label: string,
        description: string,
        schedule: string,
        task: (signal: AbortSignal) => Promise<unknown>,
    ): JobDefinition {
        return {
            id,
            label,
            description,
            schedule,
            timezone: "UTC",
            group: id,
            timeoutMs: 45_000,
            async run({ signal }): Promise<JobResult> {
                try {
                    await task(signal);

                    return {
                        status: "completed",
                        counts: { processed: 1, succeeded: 1 },
                    };
                } catch (raw) {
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
        };
    }

    return [
        define(
            "pro-entitlements",
            "Pro license",
            "Check the instance license and report issues while retaining confirmed features.",
            "0 * * * *",
            (signal) => service.refreshEntitlement(signal),
        ),
        define(
            "pro-heartbeat",
            "Pro heartbeat",
            "Report instance health to the Pro uptime service.",
            "* * * * *",
            (signal) => service.heartbeat(signal),
        ),
    ];
}
