import type { ApplicationLogPage } from "@repo/observability/log-record";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LogsPanel } from "../../app/components/settings/application/log-stream";

const fetchLogs = vi.fn();
let root: Root;
let container: HTMLDivElement;
let cache: QueryClient;
const page = (
    changes: Partial<ApplicationLogPage> = {},
): ApplicationLogPage => ({
    state: "ready",
    cursor: "next",
    reset: false,
    hasMore: false,
    entries: [
        {
            id: "entry-1",
            timestamp: "2026-10-18T12:00:00.000Z",
            event: "application.started",
            message: "Application server started",
            level: "info",
            details: { operation: "startup" },
        },
    ],
    ...changes,
});
const respond = (value = page()) => ({
    ok: true,
    status: 200,
    json: async () => value,
});
const flush = async () => {
    await act(async () => vi.advanceTimersByTimeAsync(1));
};

const advancePolling = async (delay: number) => {
    await act(async () => vi.advanceTimersByTimeAsync(delay));
    await flush();
};
const button = (label: string) => {
    const control = [...container.querySelectorAll("button")].find(
        (element) => element.textContent === label,
    );
    if (!control) throw new Error(`Missing ${label} button`);
    return control;
};

beforeEach(() => {
    vi.stubGlobal("scrollTo", vi.fn());
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("matchMedia", (query: string) => ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
    }));
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    vi.useFakeTimers();
    fetchLogs.mockReset();
    vi.stubGlobal("fetch", fetchLogs);
    cache = new QueryClient();
    Object.defineProperty(document, "hidden", {
        configurable: true,
        value: false,
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    cache.clear();
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});
const render = async () => {
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <LogsPanel />
            </QueryClientProvider>,
        ),
    );
    await flush();
};

describe("application log viewer", () => {
    it("shows the specific failure summary before the entry is expanded", async () => {
        const summary =
            "Monthly property valuation failed: Realestate.com.au limited the request rate (HTTP 429).";
        fetchLogs.mockResolvedValue(
            respond(
                page({
                    entries: [
                        {
                            id: "property-failure",
                            timestamp: "2026-11-05T05:12:07.413Z",
                            event: "property.failed",
                            message: "A property valuation operation failed",
                            level: "warn",
                            details: {
                                operation: "monthly",
                                context: { summary },
                            },
                        },
                    ],
                }),
            ),
        );
        await render();
        const trigger = container.querySelector(
            '[data-slot="log-entry"] button[aria-expanded="false"]',
        );
        expect(trigger?.textContent).toContain(summary);
        expect(trigger?.textContent).not.toContain(
            "A property valuation operation failed",
        );
    });

    it("keeps the merged process streams chronological when a later page contains older events", async () => {
        const template = page().entries[0];
        if (!template) throw new Error("Missing log fixture");
        fetchLogs
            .mockResolvedValueOnce(
                respond(
                    page({
                        hasMore: true,
                        entries: [
                            {
                                ...template,
                                id: "recent",
                                timestamp: "2026-10-18T12:01:00.000Z",
                                details: { operation: "recent_web" },
                            },
                        ],
                    }),
                ),
            )
            .mockResolvedValue(
                respond(
                    page({
                        entries: [
                            {
                                ...template,
                                id: "older",
                                details: { operation: "older_core" },
                            },
                        ],
                    }),
                ),
            );
        await render();
        await advancePolling(250);
        const entries = [
            ...container.querySelectorAll('[data-slot="log-entry"]'),
        ];
        expect(entries).toHaveLength(2);
        expect(entries[0]?.textContent).toContain("recent_web");
        expect(entries[1]?.textContent).toContain("older_core");
    });
    it("renders real entries and preserves the cursor through pause and resume", async () => {
        fetchLogs.mockResolvedValue(respond());
        await render();
        expect(container.textContent).toContain("Application server started");
        expect(container.querySelector("ol")?.getAttribute("aria-label")).toBe(
            "Application log entries",
        );
        // Status groups contain block content; the actual entries remain a valid list.
        expect(container.querySelector('[role="status"]')?.tagName).toBe("DIV");
        expect(
            [...container.querySelectorAll("ol > *")].every(
                (entry) => entry.tagName === "LI",
            ),
        ).toBe(true);
        await act(async () => button("Pause updates").click());
        await act(async () => vi.advanceTimersByTime(20_000));
        expect(fetchLogs).toHaveBeenCalledTimes(1);
        expect(container.textContent).toContain("Updates paused");
        await act(async () => button("Follow live").click());
        expect(fetchLogs).toHaveBeenLastCalledWith(
            "/api/admin/logs?cursor=next",
            expect.any(Object),
        );
        expect(
            container.querySelectorAll('[data-slot="log-entry"]'),
        ).toHaveLength(1);
    });
    it("shows loading, empty and storage-unavailable states", async () => {
        let finish: (response: ReturnType<typeof respond>) => void = () => {};
        fetchLogs.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );
        await render();
        expect(container.textContent).toContain("Loading logs");
        finish(respond(page({ state: "empty", entries: [] })));
        await flush();
        expect(container.textContent).toContain(
            "No server events have been recorded yet",
        );
        fetchLogs.mockResolvedValue(
            respond(page({ state: "unavailable", entries: [] })),
        );
        await advancePolling(2000);
        expect(container.textContent).toContain(
            "mounted log folder is writable",
        );
        expect(button("Refresh")).toBeDefined();
    });
    it("ignores a cancelled denial after a newer poll has resumed", async () => {
        let deny!: (response: Response) => void;
        fetchLogs
            .mockReturnValueOnce(
                new Promise<Response>((resolve) => {
                    deny = resolve;
                }),
            )
            .mockResolvedValue(respond());
        await render();
        await act(async () => button("Pause updates").click());
        await act(async () => button("Follow live").click());
        await flush();
        expect(container.textContent).toContain("Application server started");

        deny(new Response(null, { status: 403 }));
        await flush();
        expect(container.textContent).toContain("Streaming logs live");
        expect(container.textContent).toContain("Application server started");
    });
    it("cancels on unmount and never overlaps a slow request", async () => {
        fetchLogs.mockImplementation(() => new Promise(() => {}));
        await render();
        await act(async () => vi.advanceTimersByTime(10_000));
        expect(fetchLogs).toHaveBeenCalledTimes(1);
        const signal = fetchLogs.mock.calls[0]?.[1].signal as AbortSignal;
        await act(async () => root.unmount());
        expect(signal.aborted).toBe(true);
        root = createRoot(container);
    });
    it("backs off after a connection failure and resumes automatically", async () => {
        fetchLogs
            .mockRejectedValueOnce(new Error("network"))
            .mockResolvedValue(respond());
        await render();
        expect(container.textContent).toContain(
            "Connection lost. Reconnecting",
        );
        await advancePolling(4000);
        expect(fetchLogs).toHaveBeenCalledTimes(2);
        expect(container.textContent).toContain("Streaming logs live");
    });
    it("clears entries and stops polling when administrator access is revoked", async () => {
        fetchLogs
            .mockResolvedValueOnce(respond())
            .mockResolvedValue({ ok: false, status: 403 });
        await render();
        await advancePolling(2000);
        expect(container.textContent).toContain(
            "Administrator access is required",
        );
        expect(container.querySelectorAll("li")).toHaveLength(0);
        await act(async () => vi.advanceTimersByTime(30_000));
        expect(fetchLogs).toHaveBeenCalledTimes(2);
    });
    it("pauses hidden tabs and replaces expired cursor entries", async () => {
        fetchLogs
            .mockResolvedValueOnce(respond())
            .mockResolvedValue(respond(page({ reset: true, entries: [] })));
        await render();
        Object.defineProperty(document, "hidden", {
            configurable: true,
            value: true,
        });
        await act(async () =>
            document.dispatchEvent(new Event("visibilitychange")),
        );
        await act(async () => vi.advanceTimersByTime(10_000));
        expect(fetchLogs).toHaveBeenCalledTimes(1);
        Object.defineProperty(document, "hidden", {
            configurable: true,
            value: false,
        });
        await act(async () =>
            document.dispatchEvent(new Event("visibilitychange")),
        );
        await flush();
        expect(fetchLogs).toHaveBeenCalledTimes(2);
        expect(container.textContent).toContain("Older entries have expired");
        expect(container.querySelectorAll("li")).toHaveLength(0);
    });
});
