import { createStripeReader } from "@repo/database/stripe/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("Stripe reversal source linkage", () => {
    it.each(["refund", "adjustment"])(
        "retains original charge identity for %s without retaining payment details",
        async (type) => {
            const fetcher = vi.fn().mockResolvedValue(
                new Response(
                    JSON.stringify({
                        data: [
                            {
                                id: "txn_refund",
                                amount: -50000,
                                fee: 0,
                                net: -50000,
                                created: 1790812800,
                                currency: "aud",
                                status: "available",
                                type,
                                reporting_category:
                                    type === "refund" ? "refund" : "dispute",
                                description: null,
                                source: {
                                    id: "re_refund",
                                    charge: "ch_original",
                                    customer: null,
                                    metadata: {},
                                    payment_method: {
                                        sensitive: "discard",
                                    },
                                },
                            },
                        ],
                        has_more: false,
                    }),
                ),
            );
            const result = await createStripeReader(
                `rk_live_${"a".repeat(32)}`,
                fetcher,
            ).list(0, 1800000000, null);
            expect(result.rows[0]).toMatchObject({
                related_source_id: "ch_original",
                source_id: "re_refund",
                amount: -50000,
            });
            expect(result.rows[0]).not.toHaveProperty("payment_method");
            expect(fetcher).toHaveBeenCalledWith(
                expect.stringContaining("expand%5B%5D=data.source"),
                expect.objectContaining({ method: "GET" }),
            );
        },
    );
});
