import { createHmac } from "node:crypto";
import { configuredFetch } from "@repo/network";
import { z } from "zod";
import type { ProService } from "../../services/pro/service.js";
import type { JobDefinition, JobResult } from "../types.js";

const PUBLIC_REPOSITORY =
    "https://raw.githubusercontent.com/bradleyhodges/stash-transaction-engine/main/releases/";
const DAILY_MINUTES = 24 * 60;
const PUBLIC_TIMEOUT = 30_000;

/** Dispatches consented contributions and separately maintains the eligible catalogue channels. */
export const createMerchantCommunityJobs = (
    pro: Pick<ProService, "merchantCatalogue" | "merchantAllowance">,
    env: Readonly<Record<string, string | undefined>>,
): JobDefinition[] => [
    {
        id: "merchant-contributions",
        label: "Merchant contributions",
        description:
            "Deliver merchant reports and withdrawal requests that users approved.",
        schedule: "*/2 * * * *",
        timezone: "UTC",
        group: "merchant-contributions",
        timeoutMs: 115_000,
        enabled: true,
        run: async ({ signal }): Promise<JobResult> => {
            const { readMerchantContributionsEnabled } = await import(
                "@repo/database/instance-config"
            );
            const { deliverMerchantContribution } = await import(
                "@repo/database/merchants/contributions"
            );
            const counts = { processed: 0, sent: 0, failed: 0, deferred: 0 };

            // Acquire at most one allowance for this run, and only after claiming a submission
            let pass: Promise<string | null> | undefined;

            /** Reuse the same daily allowance for all reports in this job. */
            const allowance = (): Promise<string | null> =>
                (pass ??= pro.merchantAllowance(signal));

            // Leave the remaining time for the active claim and clean cancellation
            const stopClaimingAt = Date.now() + 70_000;
            while (
                !signal.aborted &&
                counts.processed < 8 &&
                Date.now() < stopClaimingAt
            ) {
                // Leave unclaimed reports and withdrawals queued if an administrator pauses sharing
                if (!(await readMerchantContributionsEnabled(env))) {
                    if (!counts.processed) return { status: "skipped" };
                    break;
                }

                const state = await deliverMerchantContribution(
                    configuredFetch,
                    signal,
                    allowance,
                );
                if (state === "idle") break;

                counts.processed += 1;
                if (state === "delivered") counts.sent += 1;
                else if (state === "failed") counts.failed += 1;
                else counts.deferred += 1;
            }

            if (counts.failed)
                return {
                    status: counts.sent ? "partial" : "failed",
                    counts,
                    errorCode: "work_failed",
                };
            return {
                status: counts.deferred ? "deferred" : "completed",
                counts,
            };
        },
    },
    {
        id: "merchant-catalogue",
        label: "Merchant catalogue",
        description:
            "Download and verify the latest merchant matching rules and artwork.",
        schedule: dailySchedule(env.STASH_ENCRYPTION_KEY),
        timezone: "UTC",
        group: "merchant-catalogue",
        timeoutMs: 240_000,
        enabled: true,
        run: async ({ signal, runId }) => {
            if (env.STASH_MERCHANT_CATALOGUE_ENABLED !== "true")
                return { status: "skipped" };

            // The installer provides trusted signing keys separately from the remote manifest
            const keys = z
                .record(z.string(), z.base64url().max(256))
                .safeParse(
                    JSON.parse(env.STASH_MERCHANT_CATALOGUE_KEYS ?? "{}"),
                );
            if (!keys.success || !Object.keys(keys.data).length)
                return { status: "failed", errorCode: "work_failed" };

            const {
                refreshActiveCatalogueMetadata,
                synchronizeMerchantCatalogue,
            } = await import("@repo/database/merchants/catalogue");

            // Refresh the public fallback even when the instance can also obtain a Pro lease
            const refreshed = await Promise.allSettled([
                synchronizeMerchantCatalogue(
                    {
                        channel: "public",
                        manifest: (etag, operation) =>
                            readPublic("latest/manifest.json", etag, operation),
                        artifact: (digest, operation) =>
                            readPublic(`blobs/${digest}.json`, null, operation),
                    },
                    keys.data,
                    signal,
                    runId,
                ),
                synchronizeMerchantCatalogue(
                    {
                        channel: "pro",
                        manifest: (etag, operation) =>
                            pro.merchantCatalogue({ etag }, operation),
                        artifact: (sha256, operation) =>
                            pro.merchantCatalogue({ sha256 }, operation),
                    },
                    keys.data,
                    signal,
                    runId,
                ),
            ]);

            const failed = refreshed.filter(
                (result) => result.status === "rejected",
            ).length;
            const succeeded = refreshed.filter(
                (result) =>
                    result.status === "fulfilled" &&
                    result.value !== "ineligible",
            ).length;
            if (succeeded) await refreshActiveCatalogueMetadata();

            const counts = { processed: refreshed.length, succeeded, failed };
            if (failed)
                return {
                    status: succeeded ? "partial" : "failed",
                    counts,
                    errorCode: "provider_unavailable",
                };

            return { status: "completed", counts };
        },
    },
];

/** Distributes the daily job across installations without disclosing the instance key. */
const dailySchedule = (key: string | undefined): string => {
    const digest = createHmac("sha256", key || "development-only")
        .update("merchant-catalogue-daily")
        .digest();
    const minute = digest.readUInt32BE(0) % DAILY_MINUTES;

    return `${minute % 60} ${Math.floor(minute / 60)} * * *`;
};

/** Downloads a public release file from the fixed repository without sending instance credentials. */
const readPublic = (
    path: string,
    etag: string | null,
    signal: AbortSignal,
): Promise<Response> =>
    configuredFetch(new URL(path, PUBLIC_REPOSITORY), {
        ...(etag ? { headers: { "if-none-match": etag } } : {}),
        signal: AbortSignal.any([signal, AbortSignal.timeout(PUBLIC_TIMEOUT)]),
        cache: "no-store",
        redirect: "error",
    });
