import "server-only";
import { runNotifications } from "@repo/notifications/worker";
import { captureSentryException } from "@repo/observability/error";
import { handle } from "../redbark/consumer/_lib/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export function GET(request: Request) {
    return handle(request, false, {
        secret: process.env.CRON_SECRET,
        budgetMs: 45000,
        failureCode: "notification_job_failed",
        failureMessage: "Notification processing needs attention",
        run: (_enqueue, signal) => runNotifications(signal),
        report: () =>
            captureSentryException(
                new Error("Notification processing needs attention"),
                { tags: { feature: "notifications" } },
            ),
    });
}
