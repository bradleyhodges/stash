import {
    browserProfilingIntegration,
    browserTracingIntegration,
    init,
} from "@sentry/nextjs";
import { type Diagnostics, getCommonSentryOptions } from "./config";

const POLICY_PATH = "/_core/diagnostics";

/** Read the current policy directly from core, including after a settings change in another tab. */
const browserPolicy = async (): Promise<Diagnostics | null> => {
    try {
        const response = await fetch(POLICY_PATH, {
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(3000),
        });
        if (!response.ok) return null;

        const policy: Diagnostics | null = await response.json();
        if (
            !policy ||
            !/^https:\/\/[a-f0-9]{32}@o\d+\.ingest\.us\.sentry\.io\/\d+$/.test(
                policy.dsn,
            )
        )
            return null;

        return policy;
    } catch {
        // Offline pages and maintenance responses grant no permission to send
        return null;
    }
};

/** Initialise direct browser delivery only after core admits this build and these preferences. */
export const initializeSentry = async (): Promise<void> => {
    const policy = await browserPolicy();
    if (!policy) return;

    const { dsn, release, environment } = policy;
    let current = policy;

    /** Reject stale pages across upgrades and apply revocations before each delivery. */
    const refresh = async (): Promise<Diagnostics | null> => {
        const latest = await browserPolicy();
        if (!latest || latest.dsn !== dsn || latest.release !== release) {
            current = { ...policy, issues: false, telemetry: false };
            return null;
        }

        current = latest;
        return latest;
    };

    init({
        ...getCommonSentryOptions(
            { dsn, release, environment },
            "browser",
            () => current,
            refresh,
            fetch,
        ),
        integrations: [
            ...(policy.telemetry ? [browserProfilingIntegration()] : []),
            browserTracingIntegration({
                shouldCreateSpanForRequest: (url: string) =>
                    !url.includes(POLICY_PATH) && !url.includes(".sentry.io/"),
            }),
        ],
    });
};
