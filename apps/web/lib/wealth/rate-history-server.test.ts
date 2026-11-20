import {
    bundledRateHistory,
    RATE_HISTORY_MAX_BYTES,
    RBA_RATE_HISTORY_URL,
} from "@repo/database/wealth/rate-history";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@repo/network", () => ({
    configuredFetch: (...args: Parameters<typeof fetch>) => fetch(...args),
}));
const mocks = vi.hoisted(() => ({ report: vi.fn(), warn: vi.fn() }));
vi.mock("@repo/observability/error", () => ({
    captureSentryException: mocks.report,
}));
vi.mock("@repo/observability/server", () => ({
    applicationLogger: () => ({ warn: mocks.warn }),
}));
const { loadRateHistory } = await import("./rate-history-server");

const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
];
const formatDate = (date: string) =>
    `${date.slice(8, 10)}-${months[Number(date.slice(5, 7)) - 1]}-${date.slice(0, 4)}`;
const fixture = () =>
    [
        "Frequency,Monthly,Monthly",
        "Units,Per cent per annum,Per cent per annum",
        `Publication date,${formatDate(bundledRateHistory.publishedAt)},${formatDate(bundledRateHistory.publishedAt)}`,
        "Series ID,FILRHLBVS,FILRHLBVSI",
        ...bundledRateHistory.series.ownerOccupier.points.map(
            ({ date, rate }) =>
                `${formatDate(date)},${rate},${bundledRateHistory.series.investor.points.find((point) => point.date === date)?.rate ?? ""}`,
        ),
    ].join("\n");

describe("RBA server benchmark loader", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(
            new Date(Date.parse(bundledRateHistory.retrievedAt) + 86_400_000),
        );
        vi.resetAllMocks();
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("uses a fixed public URL, three-second timeout and daily revalidation", async () => {
        const timeout = vi.spyOn(AbortSignal, "timeout");
        const fetcher = vi.fn().mockResolvedValue(new Response(fixture()));
        vi.stubGlobal("fetch", fetcher);
        const result = await loadRateHistory();
        expect(result.source).toBe("live");
        expect(result.data.series).toEqual(bundledRateHistory.series);
        expect(result.data.publishedAt).toBe(bundledRateHistory.publishedAt);
        expect(fetcher).toHaveBeenCalledWith(RBA_RATE_HISTORY_URL, {
            next: { revalidate: 86400 },
            signal: expect.any(AbortSignal),
            redirect: "error",
            headers: { Accept: "text/csv" },
        });
        expect(timeout).toHaveBeenCalledWith(3000);
        expect(mocks.report).not.toHaveBeenCalled();
    });

    it.each([
        "network",
        "timeout",
        "http",
        "invalid",
        "oversized",
        "truncated",
    ])("returns the bundled source after %s failure", async (failure) => {
        const fetcher = vi.fn();
        if (failure === "network" || failure === "timeout")
            fetcher.mockRejectedValue(new Error("private upstream payload"));
        else if (failure === "http")
            fetcher.mockResolvedValue(
                new Response("private upstream payload", { status: 503 }),
            );
        else if (failure === "oversized")
            fetcher.mockResolvedValue(
                new Response("small", {
                    headers: {
                        "content-length": String(RATE_HISTORY_MAX_BYTES + 1),
                    },
                }),
            );
        else if (failure === "truncated")
            fetcher.mockResolvedValue(
                new Response(fixture().split("\n").slice(0, -1).join("\n")),
            );
        else
            fetcher.mockResolvedValue(new Response("private upstream payload"));
        vi.stubGlobal("fetch", fetcher);
        const result = await loadRateHistory();
        expect(result).toEqual({ source: "bundled", data: bundledRateHistory });
        expect(mocks.report).toHaveBeenCalledOnce();
        expect(mocks.report.mock.calls[0]?.[0]).toBeInstanceOf(Error);
        expect(mocks.warn).toHaveBeenCalledWith(
            "wealth.failed",
            expect.objectContaining({
                operation: "load_rate_history",
                error: expect.objectContaining({
                    message: expect.any(String),
                    stack: expect.any(String),
                }),
                context: expect.objectContaining({
                    source: "RBA",
                    fallback: "bundled",
                }),
            }),
        );
        if (failure === "network" || failure === "timeout")
            expect(mocks.warn.mock.calls[0]?.[1]?.error?.message).toBe(
                "private upstream payload",
            );
    });

    it("falls back when the deadline expires after headers but before the body finishes", async () => {
        const controller = new AbortController();
        vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
        vi.stubGlobal(
            "fetch",
            vi
                .fn()
                .mockResolvedValue(
                    new Response(new ReadableStream<Uint8Array>()),
                ),
        );
        const loading = loadRateHistory();
        await Promise.resolve();
        controller.abort();
        await expect(loading).resolves.toEqual({
            data: bundledRateHistory,
            source: "bundled",
        });
    });
});
