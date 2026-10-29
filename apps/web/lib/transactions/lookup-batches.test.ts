import { expect, it, vi } from "vitest";

import { runTransactionLookups } from "./lookup-batches";

it("overlaps independent lookups without exceeding four active requests", async () => {
    vi.useFakeTimers();
    let active = 0,
        peak = 0,
        completed = 0;
    try {
        const tasks = Array.from({ length: 10 }, () => async () => {
            active++;
            peak = Math.max(peak, active);
            await new Promise<void>((resolve) => setTimeout(resolve, 10));
            active--;
            completed++;
        });
        const started = Date.now();
        const pending = runTransactionLookups(tasks);
        await vi.runAllTimersAsync();
        await pending;
        expect(peak).toBe(4);
        expect(completed).toBe(10);
        expect(Date.now() - started).toBe(30);
    } finally {
        vi.useRealTimers();
    }
});

it("reports a failed batch and does not start later batches", async () => {
    const later = vi.fn(async () => {});
    const tasks = [
        async () => {
            throw new Error("lookup failed");
        },
        async () => {},
        async () => {},
        async () => {},
        later,
    ];
    await expect(runTransactionLookups(tasks)).rejects.toThrow("lookup failed");
    expect(later).not.toHaveBeenCalled();
});
