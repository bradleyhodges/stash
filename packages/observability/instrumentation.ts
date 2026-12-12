import "server-only";

import { configuredFetch } from "@repo/network";
import { suppressTracing } from "@sentry/core";
import {
    type Destination,
    type Diagnostics,
    getCommonSentryOptions,
    type Preferences,
} from "./config";

const DISABLED = { issues: false, telemetry: false };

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

/** Fail closed while the database is unavailable or still migrating. */
const preferences = async (): Promise<Preferences> => {
    try {
        // Avoid opening the database or loading encryption keys for unconfigured builds
        const { readDiagnosticSettings } = await import(
            "@repo/database/instance-config"
        );
        const settings = await suppressTracing(() => readDiagnosticSettings());
        return {
            issues: settings.is_automatic_issue_reporting_enabled,
            telemetry: settings.is_anonymous_telemetry_enabled,
        };
    } catch {
        // Never let diagnostics interfere with startup, recovery or local logging
        return DISABLED;
    }
};

/** Return only the browser's public ingestion key, build identifiers and effective flags. */
export const browserDiagnostics = async (): Promise<Diagnostics | null> => {
    const destination = destinationFor("app");
    if (!destination) return null;

    const permissions = await preferences();
    if (!permissions.issues && !permissions.telemetry) return null;

    return { ...destination, ...permissions };
};

/** Initialise server sampling without polling a database that could be in recovery. */
export const serverOptions = async (runtime: "web" | "core") => {
    const destination = destinationFor(runtime === "web" ? "app" : "core");
    if (!destination) return null;

    let latest = DISABLED;
    let nextRefresh = 0;
    let pending: Promise<Preferences> | undefined;

    /** Deduplicate concurrent permission reads, including those started by tracing hooks. */
    const refresh = (): Promise<Preferences> => {
        pending ??= preferences().then((settings) => {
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

    await refresh();
    const options = getCommonSentryOptions(
        destination,
        runtime,
        current,
        refresh,
        (url, init) => suppressTracing(() => configuredFetch(url, init)),
    );

    // A missing native binary on an unsupported development platform must not stop Stash
    const integrations = [];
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
        beforeSend: async (...args: Parameters<typeof options.beforeSend>) => {
            await refresh();
            return options.beforeSend(...args);
        },
    };
};
