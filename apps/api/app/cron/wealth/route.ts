import "server-only";
import { captureDailySnapshots } from "@repo/database/wealth/jobs";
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
            return captureDailySnapshots(signal);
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
