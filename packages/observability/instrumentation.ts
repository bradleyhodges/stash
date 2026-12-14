import "server-only";

import { configuredFetch } from "@repo/network";
import {
    type ErrorEvent,
    type EventHint,
    type Integration,
    suppressTracing,
} from "@sentry/core";
import {
    type CommonSentryOptions,
    type Destination,
    DISABLED,
    type Diagnostics,
    getCommonSentryOptions,
    type Preferences,
    readPreferences,
} from "./config";

/** Require an explicit local DSN or a release admitted by the container supervisor. */
export const destinationFor = (app: "app" | "core"): Destination | null => {
    const development = process.env.NODE_ENV === "development";
    const revision = process.env.STASH_DIAGNOSTICS_REVISION;

    if (
        !development &&
        (process.env.NODE_ENV !== "production" ||
            !revision ||
            !/^[a-f0-9]{40}$/.test(revision))
    )
        return null;

    // Reject DSNs with credentials, paths or hosts outside the Sentry ingestion service
    const dsn =
        app === "app"
            ? process.env.STASH_SENTRY_APP_DSN
            : process.env.STASH_SENTRY_CORE_DSN;
    if (
        !dsn ||
        !/^https:\/\/[a-f0-9]{32}@o\d+\.ingest\.us\.sentry\.io\/\d+$/.test(dsn)
    )
        return null;

    return {
        dsn,
        release: `stash-${app}@${development ? "local" : revision}`,
        environment: development ? "development" : "production",
    };
};

/** Read the current permissions without tracing or caching the database query. */
const preferences = async (signal: AbortSignal): Promise<Preferences> => {
    // Avoid opening the database or loading encryption keys for unconfigured builds
    const { readDiagnosticSettings } = await import(
        "@repo/database/instance-config"
    );

    // A slow module load can consume the budget before a query even starts
    signal.throwIfAborted();
    const settings = await suppressTracing(() =>
        readDiagnosticSettings(signal),
    );

    return {
        issues: settings.is_automatic_issue_reporting_enabled,
        telemetry: settings.is_anonymous_telemetry_enabled,
    };
};

/** Return only the browser's public ingestion key, build identifiers and effective flags. */
export const browserDiagnostics = async (): Promise<Diagnostics | null> => {
    const destination = destinationFor("app");
    if (!destination) return null;

    const permissions = await readPreferences(preferences);
    if (!permissions.issues && !permissions.telemetry) return null;

    return { ...destination, ...permissions };
};

type ServerOptions = Omit<CommonSentryOptions, "beforeSend"> & {
    integrations: Integration[];
    beforeSend: (
        event: ErrorEvent,
        hint: EventHint,
    ) => Promise<ErrorEvent | null>;
};

/** Initialise server sampling without blocking readiness on instance settings. */
export const serverOptions = async (
    runtime: "web" | "core",
): Promise<ServerOptions | null> => {
    const destination = destinationFor(runtime === "web" ? "app" : "core");
    if (!destination) return null;

    let latest = DISABLED;
    let nextRefresh = 0;
    let pending: Promise<Preferences> | undefined;

    /** Share a bounded policy read only for local sampling and error filtering. */
    const refresh = (): Promise<Preferences> => {
        pending ??= readPreferences(preferences).then((settings) => {
            latest = settings;
            nextRefresh = Date.now() + 5000;
            pending = undefined;
            return latest;
        });
        return pending;
    };

    /** Refresh on demand and recheck at delivery so occasional requests can still be sampled. */
    const current = (): Preferences => {
        if (Date.now() >= nextRefresh) void refresh();
        return latest;
    };

    // Start disabled while the initial read runs independently of application startup
    void refresh();

    // Each delivery must see opt-outs committed since a pending sampling read began
    const options = getCommonSentryOptions(
        destination,
        runtime,
        current,
        preferences,
        (url, init) => suppressTracing(() => configuredFetch(url, init)),
    );

    // A missing native binary on an unsupported development platform must not stop Stash
    const integrations: Integration[] = [];
    if (process.env.STASH_IS_ANONYMOUS_TELEMETRY_ENABLED !== "false") {
        try {
            const { nodeProfilingIntegration } = await import(
                "@sentry/profiling-node"
            );
            integrations.push(nodeProfilingIntegration());
        } catch {
            console.warn(
                "Stash CPU profiling is unavailable on this platform.",
            );
        }
    }

    return {
        ...options,
        integrations,
        // A failure may be the first activity after an idle period
        beforeSend: async (
            event: ErrorEvent,
            hint: EventHint,
        ): Promise<ErrorEvent | null> => {
            await refresh();

            return options.beforeSend(event, hint);
        },
    };
};
