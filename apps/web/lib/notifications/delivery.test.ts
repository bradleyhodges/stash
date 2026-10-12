import type { Transaction } from "@repo/database/transaction";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { finishDeliveryInTransaction } from "@repo/notifications/repository/delivery";

const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const lease = "07589a4a-ec61-4667-9679-51c8ddfa84a1";
const input = { id, lease, status: "accepted" as const, retrySeconds: 60 };

describe("notification completion identifiers", () => {
    it.each([
        "pending",
        "accepted",
        "failed",
        "uncertain",
        "cancelled",
    ] as const)(
        "records %s for a raw ULID delivery using its UUID lease",
        async (status) => {
            const query = vi.fn().mockResolvedValue([{ id }]);
            await finishDeliveryInTransaction(query as unknown as Transaction, {
                ...input,
                status,
            });
            expect(query).toHaveBeenCalledTimes(1);
            expect(query.mock.calls[0]).toContain(id);
            expect(query.mock.calls[0]).toContain(lease);
            expect(query.mock.calls[0]).toContain(status);
        },
    );
    it.each([lease, `notification_${id}`, "invalid"])(
        "rejects an invalid internal delivery ID %s before writing",
        async (invalid) => {
            const query = vi.fn();
            await expect(
                finishDeliveryInTransaction(query as unknown as Transaction, {
                    ...input,
                    id: invalid,
                }),
            ).rejects.toThrow();
            expect(query).not.toHaveBeenCalled();
        },
    );
    it("continues to require UUID leases and rejects stale claims", async () => {
        const query = vi.fn().mockResolvedValue([]);
        await expect(
            finishDeliveryInTransaction(query as unknown as Transaction, {
                ...input,
                lease: id,
            }),
        ).rejects.toThrow();
        expect(query).not.toHaveBeenCalled();
        await expect(
            finishDeliveryInTransaction(query as unknown as Transaction, input),
        ).rejects.toMatchObject({
            status: 409,
            message: "Delivery lease expired",
        });
    });
});
