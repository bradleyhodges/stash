import "server-only";
import { createSupabaseServiceClient, type Json } from "@repo/database";
import { type StripeClaim, syncStripe } from "@repo/database/stripe/sync";
import { captureSentryException } from "@repo/observability/error";
import { z } from "zod/v4";
import { handle } from "../redbark/consumer/_lib/handler.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const claimSchema = z
    .array(
        z.object({
            id: z.uuid(),
            user: z.string(),
            encrypted_key: z.string(),
            lease_token: z.uuid(),
            sync_from: z.number().int().nonnegative(),
            sync_until: z.number().int().nonnegative(),
            sync_cursor: z.string().nullable(),
        }),
    )
    .max(1);

export function GET(request: Request) {
    return handle(request, false, {
        secret: process.env.CRON_SECRET,
        budgetMs: 45_000,
        failureCode: "stripe_sync_failed",
        failureMessage: "Stripe import failed; inspect the connection status",
        async run(_enqueue, signal) {
            const db = await createSupabaseServiceClient();
            let claims: StripeClaim[] = [];
            return syncStripe(
                {
                    async claim() {
                        const result = await db
                            .rpc("stripe_claim", { p_limit: 1 })
                            .abortSignal(signal);
                        if (result.error)
                            throw new Error("stripe_claim_failed");
                        claims = claimSchema.parse(result.data);
                        return claims;
                    },
                    async pending(connection) {
                        const owner = claims.find(
                            (row) => row.id === connection,
                        )?.user;
                        if (!owner) throw new Error("stripe_claim_missing");
                        const result = await db
                            .from("stripe_transaction")
                            .select("id")
                            .eq("connection_id", connection)
                            .eq("user", owner)
                            .eq("status", "pending")
                            .order("observed_at")
                            .limit(1)
                            .abortSignal(signal);
                        if (result.error)
                            throw new Error("stripe_pending_failed");
                        return (result.data ?? []).map((row) => row.id);
                    },
                    async checkpoint(
                        connection,
                        lease,
                        rows,
                        cursor,
                        complete,
                    ) {
                        const result = await db
                            .rpc("stripe_checkpoint", {
                                p_connection: connection,
                                p_lease: lease,
                                p_transactions: rows as unknown as Json,
                                ...(cursor === null
                                    ? {}
                                    : { p_cursor: cursor }),
                                p_complete: complete,
                            })
                            .abortSignal(signal);
                        if (result.error)
                            throw new Error("stripe_checkpoint_failed");
                    },
                    async fail(connection, lease, code) {
                        // The run may already have timed out; allow a short independent window for failure visibility.
                        const result = await db
                            .rpc("stripe_fail", {
                                p_connection: connection,
                                p_lease: lease,
                                p_code: code,
                            })
                            .abortSignal(AbortSignal.timeout(5000));
                        if (result.error)
                            throw new Error("stripe_health_failed");
                    },
                    async refresh(connection, lease, rows) {
                        const result = await db
                            .rpc("stripe_refresh_pending", {
                                p_connection: connection,
                                p_lease: lease,
                                p_transactions: rows as unknown as Json,
                            })
                            .abortSignal(signal);
                        if (result.error)
                            throw new Error("stripe_pending_refresh_failed");
                    },
                    async release(connection, lease) {
                        const result = await db
                            .rpc("stripe_release", {
                                p_connection: connection,
                                p_lease: lease,
                            })
                            .abortSignal(AbortSignal.timeout(5000));
                        if (result.error)
                            throw new Error("stripe_release_failed");
                    },
                },
                signal,
            );
        },
        report() {
            captureSentryException(new Error("Stripe cache import failed"), {
                tags: { feature: "stripe.sync" },
            });
        },
    });
}
