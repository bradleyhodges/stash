import "server-only";

import { captureDailySnapshots } from "@repo/database/wealth/jobs";
import { captureSentryException } from "@repo/observability/error";
import { handle } from "./consumer/_lib/handler.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Capture daily totals and first-day monthly details from cached portfolio values. */
export function GET(request: Request) {
    return handle(request, false, {
        secret: process.env.CRON_SECRET,
        budgetMs: 45_000,
        failureCode: "realestate_snapshot_failed",
        failureMessage:
            "Real estate snapshot job failed; inspect realestate_snapshot_job",
        async run(_enqueue, signal) {
            return captureDailySnapshots(signal);
        },
        report(error) {
            captureSentryException(error, {
                tags: { feature: "realestate.snapshots" },
            });
        },
    });
}
