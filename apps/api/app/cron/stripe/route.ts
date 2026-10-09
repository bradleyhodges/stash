import "server-only";
import { createStripeSyncStore } from "@repo/database/stripe/store";
import { syncStripe } from "@repo/database/stripe/sync";
import { captureSentryException } from "@repo/observability/error";
import { handle } from "../redbark/consumer/_lib/handler.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export function GET(request: Request) {
    return handle(request, false, {
        secret: process.env.CRON_SECRET,
        budgetMs: 45_000,
        failureCode: "stripe_sync_failed",
        failureMessage: "Stripe import failed; inspect the connection status",
        async run(_enqueue, signal) {
            return syncStripe(await createStripeSyncStore(signal), signal);
        },
        report() {
            captureSentryException(new Error("Stripe cache import failed"), {
                tags: { feature: "stripe.sync" },
            });
        },
    });
}
