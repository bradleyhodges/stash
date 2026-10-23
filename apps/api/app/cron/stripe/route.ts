import "server-only";
import { getInstanceConfig } from "@repo/database/instance-config";
import { createStripeReader } from "@repo/database/stripe/client";
import { createStripeSyncStore } from "@repo/database/stripe/store";
import { syncStripe } from "@repo/database/stripe/sync";
import { configuredFetch } from "@repo/network";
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
            if (!(await getInstanceConfig()).is_stripe_api_enabled)
                return {
                    connections: 0,
                    pages: 0,
                    updated: 0,
                    failed: 0,
                    status: "complete",
                    skippedReason: "not_configured",
                };
            return syncStripe(await createStripeSyncStore(signal), signal, {
                reader: (key) => createStripeReader(key, configuredFetch),
            });
        },
        report() {
            captureSentryException(new Error("Stripe cache import failed"), {
                tags: { feature: "stripe.sync" },
            });
        },
    });
}
