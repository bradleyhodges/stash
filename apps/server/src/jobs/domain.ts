import { reportCoreFailure } from "../logging.js";
import type { JobDefinition, JobResult } from "./types.js";

const HISTORY_COUNTER_MAX = 1_000_000_000;

type Context = Parameters<JobDefinition["run"]>[0];
type Result = Record<string, unknown>;
type Runner = (context: Context) => Promise<Result>;
interface DomainRunners {
    redbark: (enqueue: boolean, context: Context) => Promise<Result>;
    transactionMatching: Runner;
    merchants: Runner;
    metals: Runner;
    wealth: Runner;
    stripe: Runner;
    notifications: Runner;
    report: (
        id: string,
        error?: unknown,
        context?: Record<string, unknown>,
    ) => void | Promise<void>;
    market?: Runner;
    properties?: Runner;
}

const DEFAULT_RUNNERS: DomainRunners = {
    redbark: async (enqueue, context) =>
        (await import("./redbark/adapter.js")).runRedbark(enqueue, context),
    transactionMatching: async ({ signal }) =>
        (await import("@repo/database/budget-matching/jobs")).runBillMatching(
            signal,
        ),
    merchants: async (context) =>
        (await import("./merchants/adapter.js")).runMerchants(context),
    metals: async (context) =>
        (await import("./metals/adapter.js")).runMetals(context),
    wealth: async ({ signal }) =>
        (await import("@repo/database/wealth/jobs")).captureDailySnapshots(
            signal,
        ),
    stripe: async ({ signal }) => {
        const { getInstanceConfig } = await import(
            "@repo/database/instance-config"
        );
        if (!(await getInstanceConfig()).is_stripe_api_enabled)
            return { status: "complete", skippedReason: "not_configured" };

        // Load the provider and its store only after confirming the feature is enabled
        signal.throwIfAborted();
        const [
            { createStripeSyncStore },
            { syncStripe },
            { createStripeReader },
            { configuredFetch },
        ] = await Promise.all([
            import("@repo/database/stripe/store"),
            import("@repo/database/stripe/sync"),
            import("@repo/database/stripe/client"),
            import("@repo/network"),
        ]);

        return syncStripe(await createStripeSyncStore(signal), signal, {
            reader: (key) => createStripeReader(key, configuredFetch),
        });
    },
    notifications: async ({ signal }) =>
        (await import("@repo/notifications/worker")).runNotifications(signal),
    report: (id, error, context) =>
        reportCoreFailure("jobs.failed", "domain_job", error, {
            context: { jobId: id, ...context },
        }),
};

const count = (value: unknown): number | undefined =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0
        ? Math.min(value, HISTORY_COUNTER_MAX)
        : undefined;

/**
 * Translate domain results into aggregate history without persisting provider detail.
 *
 * @param id - The job whose counters identify successful work.
 * @param raw - The runner's domain-specific result.
 *
 * @returns A safe history result with bounded counters and fixed failure codes.
 */
const result = (id: string, raw: Result): JobResult => {
    const counts: NonNullable<JobResult["counts"]> = {};
    const set = (key: keyof typeof counts, value: unknown): void => {
        const number = count(value);
        if (number !== undefined) counts[key] = number;
    };

    for (const key of [
        "processed",
        "failed",
        "pending",
        "deferred",
        "skipped",
    ] as const)
        set(key, raw[key]);

    // Translate each runner's unit of work into the shared history fields
    if (id.startsWith("redbark-")) {
        set("processed", raw.pages);
        set("succeeded", raw.pages);
        const failures = count(raw.failures);
        if (failures !== undefined)
            counts.failed = Math.max(counts.failed ?? 0, failures);
    } else if (id === "transaction-matching") set("succeeded", raw.matched);
    else if (id === "wealth") set("succeeded", raw.captured);
    else if (
        id === "metals" ||
        id === "stripe" ||
        id === "market" ||
        id === "property-valuations"
    )
        set("succeeded", raw.updated);
    else if (id === "notifications") set("sent", raw.accepted);
    else if (id === "merchants") {
        set(
            "processed",
            (count(raw.processed) ?? 0) + (count(raw.rulesProcessed) ?? 0),
        );
        set(
            "succeeded",
            (count(raw.succeeded) ?? 0) + (count(raw.rulesMatched) ?? 0),
        );
    }

    // A failed run is partial only when some meaningful work succeeded
    const failures = (counts.failed ?? 0) > 0 || raw.status === "failed";
    const successes = (counts.succeeded ?? 0) + (counts.sent ?? 0);
    const status: JobResult["status"] = failures
        ? successes > 0
            ? "partial"
            : "failed"
        : raw.status === "partial"
          ? "partial"
          : raw.skippedReason
            ? "skipped"
            : raw.status === "busy"
              ? "busy"
              : raw.status === "pending" ||
                  raw.status === "deferred" ||
                  raw.rulesRemaining === true
                ? "deferred"
                : "completed";

    return {
        status,
        counts,
        ...(failures ? { errorCode: "work_failed" as const } : {}),
    };
};

/**
 * Register domain work for the core scheduler.
 *
 * @param overrides - Optional injected runners for features and fixture environments.
 *
 * @returns Job definitions with shared groups and aggregate result handling.
 */
export const createDomainJobs = (
    overrides: Partial<DomainRunners> = {},
): readonly JobDefinition[] => {
    const runners = { ...DEFAULT_RUNNERS, ...overrides };

    /**
     * Bind a domain runner to scheduling metadata and common result handling.
     *
     * @param id - The durable job identifier.
     * @param label - The display name.
     * @param description - The job's visible purpose.
     * @param schedule - Its default five-field UTC cron schedule.
     * @param timeoutMs - The cancellation deadline imposed by the scheduler.
     * @param runner - The domain work for each claimed run.
     * @param group - The key that prevents overlapping related jobs.
     *
     * @returns A scheduler definition with safe outcome reporting.
     */
    const define = (
        id: string,
        label: string,
        description: string,
        schedule: string,
        timeoutMs: number,
        runner: Runner,
        group: string = id,
    ): JobDefinition => ({
        id,
        label,
        description,
        schedule,
        timeoutMs,
        timezone: "UTC",
        group,
        run: async (context: Context): Promise<JobResult> => {
            context.signal.throwIfAborted();
            let outcome: JobResult;
            let failure: unknown;
            try {
                outcome = result(id, await runner(context));
            } catch (error) {
                // Let scheduler cancellation supersede a transient domain failure
                context.signal.throwIfAborted();
                failure = error;
                outcome = { status: "failed", errorCode: "work_failed" };
            }

            context.signal.throwIfAborted();
            if (outcome.errorCode)
                await runners.report(id, failure, {
                    runId: context.runId,
                    group,
                    status: outcome.status,
                    counts: outcome.counts,
                    stage: failure === undefined ? "result" : "run",
                    ...(failure === undefined
                        ? {
                              action: "Review the individual operation failures from this run for their causes.",
                          }
                        : {}),
                });

            return outcome;
        },
    });

    return [
        ...(runners.properties
            ? [
                  define(
                      "property-valuations",
                      "Property values",
                      "Check due Australian property estimates for Stash Pro.",
                      "3-59/5 * * * *",
                      240000,
                      runners.properties,
                      "property-valuations",
                  ),
              ]
            : []),
        ...(runners.market
            ? [
                  define(
                      "market",
                      "Market prices",
                      "Refresh Pro currency, crypto and precious metal observations.",
                      "7 * * * *",
                      120000,
                      runners.market,
                      "market",
                  ),
              ]
            : []),
        define(
            "redbark-snapshot",
            "Import from Redbark",
            "Checks Redbark for connected accounts and imports available balances and transactions into Stash.",
            "0 * * * *",
            240000,
            (context) => runners.redbark(true, context),
            "redbark",
        ),
        define(
            "redbark-drain",
            "Continue pending imports",
            "Continues any unfinished Redbark import from where it left off.",
            "*/5 * * * *",
            240000,
            (context) => runners.redbark(false, context),
            "redbark",
        ),
        define(
            "transaction-matching",
            "Transaction matching",
            "Match synced payments to budget items and linked debts.",
            "*/5 * * * *",
            240000,
            runners.transactionMatching,
        ),
        define(
            "merchants",
            "Merchants",
            "Match merchants and refresh their details and artwork.",
            "2-59/5 * * * *",
            240000,
            runners.merchants,
        ),
        define(
            "metals",
            "Metal prices",
            "Refresh daily precious metal prices.",
            "5 0 * * *",
            45000,
            runners.metals,
        ),
        define(
            "wealth",
            "Wealth snapshots",
            "Record daily portfolio totals and monthly details.",
            "15 * * * *",
            45000,
            runners.wealth,
        ),
        define(
            "stripe",
            "Stripe imports",
            "Continue connected Stripe transaction imports.",
            "*/5 * * * *",
            45000,
            runners.stripe,
        ),
        define(
            "notifications",
            "Notifications",
            "Prepare and deliver pending notifications.",
            "*/5 * * * *",
            45000,
            runners.notifications,
        ),
    ];
};
