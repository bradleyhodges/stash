import {
    browserProfilingIntegration,
    browserTracingIntegration,
    init,
} from "@sentry/nextjs";
import {
    type Destination,
    DISABLED,
    type Diagnostics,
    getCommonSentryOptions,
    type Preferences,
} from "./config";

const POLICY_PATH = "/_core/diagnostics";

/** Read the current policy directly from core, including after a settings change in another tab. */
const browserPolicy = async (
    deadline?: AbortSignal,
): Promise<Diagnostics | null> => {
    try {
        // Keep the short browser limit even when called from a longer delivery operation
        const timeout = AbortSignal.timeout(3000);
        const response = await fetch(POLICY_PATH, {
            cache: "no-store",
            redirect: "error",
            signal: deadline ? AbortSignal.any([deadline, timeout]) : timeout,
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
    let destination: Destination | undefined;
    let current: Preferences = DISABLED;
    let recovering = false;

    /** Reject stale pages across upgrades and apply revocations before each delivery. */
    const refresh = async (
        signal?: AbortSignal,
    ): Promise<Diagnostics | null> => {
        const latest = await browserPolicy(signal);
        if (
            !latest ||
            (destination &&
                (latest.dsn !== destination.dsn ||
                    latest.release !== destination.release))
        ) {
            current = DISABLED;
            return null;
        }

        // Install the SDK once, including when the first successful read follows an outage
        current = latest;
        if (destination) return latest;

        const { dsn, release, environment } = latest;
        destination = { dsn, release, environment };
        init({
            ...getCommonSentryOptions(
                destination,
                "browser",
                () => current,
                refresh,
                fetch,
            ),
            integrations: [
                ...(latest.telemetry ? [browserProfilingIntegration()] : []),
                browserTracingIntegration({
                    shouldCreateSpanForRequest: (url: string) =>
                        !url.includes(POLICY_PATH) &&
                        !url.includes(".sentry.io/"),
                }),
            ],
        });

        return latest;
    };

    /** Retry disabled reporting on browser activity even when no envelope can enter the queue. */
    const recover = async (): Promise<void> => {
        if (recovering || current.issues || current.telemetry) return;

        recovering = true;
        try {
            await refresh();
        } finally {
            recovering = false;
        }
    };

    // Revisit policy on reconnect or return to the tab without polling unconfigured instances
    if (typeof window !== "undefined") {
        window.addEventListener("online", recover);
        window.addEventListener("focus", recover);
    }

    await recover();
};
