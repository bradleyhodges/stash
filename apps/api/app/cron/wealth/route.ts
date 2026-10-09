import "server-only";
import { createSupabaseServiceClient } from "@repo/database";
import { captureSentryException } from "@repo/observability/error";
import { handle } from "../redbark/consumer/_lib/handler.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Capture dated cached values once daily; this job never refreshes bank providers. */
export function GET(request: Request) {
    return handle(request, false, {
        secret: process.env.CRON_SECRET,
        budgetMs: 45_000,
        failureCode: "wealth_snapshot_failed",
        failureMessage:
            "Wealth snapshot job failed; inspect wealth_snapshot_job",
        async run(_enqueue, signal) {
            const db = await createSupabaseServiceClient();
            const { data, error } = await db
                .rpc("wealth_capture_daily_snapshots", { p_limit: 100 })
                .abortSignal(signal);
            if (error)
                throw new Error(`Wealth snapshot job failed: ${error.code}`);
            if (!data || typeof data !== "object" || Array.isArray(data))
                throw new Error("Invalid snapshot job result");
            return data;
        },
        report() {
            captureSentryException(
                new Error(
                    "Wealth snapshot job failed; inspect wealth_snapshot_job",
                ),
                { tags: { feature: "wealth.snapshots" } },
            );
        },
    });
}
