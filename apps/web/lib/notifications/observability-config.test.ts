import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    init: vi.fn(),
    config: vi.fn(),
    fetch: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@sentry/nextjs", () => ({
    init: mocks.init,
    browserTracingIntegration: vi.fn(),
    browserProfilingIntegration: vi.fn(),
}));
vi.mock("@repo/database/instance-config", () => ({
    readDiagnosticSettings: mocks.config,
}));
vi.mock("@repo/network", () => ({ configuredFetch: mocks.fetch }));
vi.mock("@sentry/profiling-node", () => ({
    nodeProfilingIntegration: () => ({ name: "Profiling" }),
}));

import { initializeSentry } from "@repo/observability/client";
import {
    type CommonSentryOptions,
    getCommonSentryOptions,
} from "@repo/observability/config";
import {
    browserDiagnostics,
    serverOptions,
} from "@repo/observability/instrumentation";
import { applicationIssue, expectedFailure } from "@repo/observability/issues";

const DSN = `https://${"a".repeat(32)}@o1.ingest.us.sentry.io/1`;
const DESTINATION = {
    dsn: DSN,
    release: "stash-app@local",
    environment: "development",
} as const;

/** Send a projected issue directly through the SDK queue to exercise its final permission check. */
const sendIssue = async (
    transport: ReturnType<CommonSentryOptions["transport"]>,
): Promise<void> => {
    await transport.send([
        { event_id: "1", sent_at: "" },
        [
            [
                { type: "event" },
                {
                    exception: {
                        values: [
                            { value: "Unexpected Stash application error" },
                        ],
                    },
                },
            ],
        ],
    ]);
};

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

describe("instance diagnostics", () => {
    it("fails closed on missing policy and exposes only public browser settings", async () => {
        vi.stubEnv("NODE_ENV", "development");
        vi.stubEnv("STASH_SENTRY_APP_DSN", DSN);
        mocks.config.mockRejectedValueOnce(new Error("migration pending"));
        expect(await browserDiagnostics()).toBeNull();
        mocks.config.mockResolvedValue({
            is_automatic_issue_reporting_enabled: false,
            is_anonymous_telemetry_enabled: true,
            redbark_api_key: "private",
        });
        expect(await browserDiagnostics()).toEqual({
            dsn: DSN,
            release: "stash-app@local",
            environment: "development",
            issues: false,
            telemetry: true,
        });
        const options = await serverOptions("web");
        expect(options?.profileLifecycle).toBe("trace");
        expect(options?.profileSessionSampleRate).toBe(1);
        expect(options?.tracesSampler({ name: "GET /health" })).toBe(0);
        await vi.waitFor(() =>
            expect(options?.tracesSampler({ name: "GET /api/wealth" })).toBe(1),
        );
        expect(options).not.toHaveProperty("tunnel");

        const transport = options?.transport({
            url: "https://example.invalid",
            recordDroppedEvent: vi.fn(),
        });
        mocks.fetch.mockResolvedValue(new Response(null));
        await transport?.send([
            {},
            [
                [
                    {
                        type: "span",
                        item_count: 0,
                        content_type:
                            "application/vnd.sentry.items.span.v2+json",
                    },
                    { items: [] },
                ],
            ],
        ]);
        expect(mocks.fetch).toHaveBeenCalledOnce();
        mocks.config.mockRejectedValue(new Error("offline"));
        await transport?.send([
            {},
            [
                [
                    {
                        type: "span",
                        item_count: 0,
                        content_type:
                            "application/vnd.sentry.items.span.v2+json",
                    },
                    { items: [] },
                ],
            ],
        ]);
        expect(mocks.fetch).toHaveBeenCalledOnce();
    });

    it("starts without a policy, bounds a stalled read and recovers on later activity", async () => {
        vi.stubEnv("NODE_ENV", "development");
        vi.stubEnv("STASH_SENTRY_APP_DSN", DSN);
        const deadline = new AbortController();
        vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(deadline.signal);
        const clock = vi.spyOn(Date, "now").mockReturnValue(0);
        mocks.config
            .mockReturnValueOnce(new Promise(() => {}))
            .mockResolvedValue({
                is_automatic_issue_reporting_enabled: true,
                is_anonymous_telemetry_enabled: true,
            });

        // Readiness must not wait for the first query to acquire a connection
        const options = await serverOptions("web");
        expect(options?.tracesSampler({ name: "GET /api/wealth" })).toBe(0);
        await vi.waitFor(() =>
            expect(mocks.config).toHaveBeenCalledWith(deadline.signal),
        );

        // A hung reader must release the shared refresh so a subsequent request can resample
        deadline.abort();
        await options?.beforeSend({ type: undefined }, {});
        clock.mockReturnValue(6000);
        await vi.waitFor(() =>
            expect(options?.tracesSampler({ name: "GET /api/wealth" })).toBe(1),
        );
    });

    it("reads fresh permission for delivery after a save even while older sampling is pending", async () => {
        vi.stubEnv("NODE_ENV", "development");
        vi.stubEnv("STASH_SENTRY_APP_DSN", DSN);
        const enabled = {
            is_automatic_issue_reporting_enabled: true,
            is_anonymous_telemetry_enabled: false,
        };
        mocks.config.mockResolvedValue(enabled);
        const options = await serverOptions("web");
        if (!options) throw new Error("Expected configured server options");
        const transport = options.transport({
            url: "https://example.invalid",
            recordDroppedEvent: vi.fn(),
        });
        mocks.fetch.mockResolvedValue(new Response(null));
        await options.beforeSend({ type: undefined }, {});

        // Hold a read that observed the old setting, then simulate an opt-out in the other process
        let resolvePrior: ((settings: typeof enabled) => void) | undefined;
        const prior = new Promise<typeof enabled>((resolve) => {
            resolvePrior = resolve;
        });
        mocks.config.mockClear().mockReturnValueOnce(prior);
        const pending = options.beforeSend({ type: undefined }, {});
        await vi.waitFor(() => expect(mocks.config).toHaveBeenCalledOnce());
        mocks.config.mockResolvedValue({
            ...enabled,
            is_automatic_issue_reporting_enabled: false,
        });

        const delivery = sendIssue(transport);
        resolvePrior?.(enabled);
        await Promise.all([pending, delivery]);
        expect(mocks.config).toHaveBeenCalledTimes(2);
        expect(mocks.fetch).not.toHaveBeenCalled();
    });

    it("shares one delivery deadline across policy and POST and frees stalled queue slots", async () => {
        const allowed = { issues: true, telemetry: false };
        const read = vi
            .fn()
            .mockReturnValueOnce(new Promise(() => {}))
            .mockResolvedValue(allowed);
        const options = getCommonSentryOptions(
            DESTINATION,
            "web",
            () => allowed,
            read,
            mocks.fetch,
        );
        const transport = options.transport({
            url: "https://example.invalid",
            recordDroppedEvent: vi.fn(),
        });
        const stalled = new AbortController();
        const successful = new AbortController();
        const timeout = vi
            .spyOn(AbortSignal, "timeout")
            .mockReturnValueOnce(stalled.signal)
            .mockReturnValueOnce(successful.signal);
        mocks.fetch.mockResolvedValue(new Response(null));

        const delivery = sendIssue(transport);
        expect(timeout).toHaveBeenCalledWith(10_000);
        expect(read).toHaveBeenCalledWith(stalled.signal);
        stalled.abort();
        await delivery;
        expect(await transport.flush(100)).toBe(true);
        expect(mocks.fetch).not.toHaveBeenCalled();

        await sendIssue(transport);
        expect(read).toHaveBeenLastCalledWith(successful.signal);
        expect(mocks.fetch).toHaveBeenCalledWith(
            "https://example.invalid",
            expect.objectContaining({
                method: "POST",
                signal: successful.signal,
            }),
        );
    });

    it("recovers initial and delivery policy timeouts on browser activity without bypassing opt-outs", async () => {
        const browser = new EventTarget();
        vi.stubGlobal("window", browser);
        const policy = { ...DESTINATION, issues: true, telemetry: false };
        const fetcher = vi
            .fn()
            .mockRejectedValueOnce(new Error("offline"))
            .mockResolvedValueOnce(Response.json(policy))
            .mockRejectedValueOnce(new Error("timeout"))
            .mockResolvedValueOnce(Response.json(policy))
            .mockResolvedValueOnce(Response.json(policy))
            .mockResolvedValueOnce(new Response(null))
            .mockResolvedValueOnce(Response.json(null));
        vi.stubGlobal("fetch", fetcher);

        // Recover without a reload even when no SDK was installed on the initial page load
        await initializeSentry();
        expect(mocks.init).not.toHaveBeenCalled();
        browser.dispatchEvent(new Event("online"));
        await vi.waitFor(() => expect(mocks.init).toHaveBeenCalledOnce());
        const options: CommonSentryOptions = mocks.init.mock.calls[0]?.[0];
        const transport = options.transport({
            url: "https://example.invalid",
            recordDroppedEvent: vi.fn(),
        });
        const event = {
            type: undefined,
            exception: {
                values: [
                    {
                        stacktrace: {
                            frames: [
                                { filename: "/_next/static/chunks/app.js" },
                            ],
                        },
                    },
                ],
            },
        };
        expect(options.beforeSend(event, {})).not.toBeNull();
        await sendIssue(transport);
        expect(options.beforeSend(event, {})).toBeNull();

        // The first issue after recovery can be delivered, but a subsequent revocation stops the next one
        browser.dispatchEvent(new Event("focus"));
        await vi.waitFor(() =>
            expect(options.beforeSend(event, {})).not.toBeNull(),
        );
        await sendIssue(transport);
        await sendIssue(transport);
        expect(mocks.init).toHaveBeenCalledOnce();
        expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
            ...Array(5).fill("/_core/diagnostics"),
            "https://example.invalid",
            "/_core/diagnostics",
        ]);
    });

    it("omits session replay and checks the current policy before direct browser delivery", async () => {
        const policy = {
            dsn: DSN,
            release: "stash-app@local",
            environment: "development",
            issues: true,
            telemetry: false,
        };
        const fetcher = vi
            .fn()
            .mockResolvedValueOnce(Response.json(null))
            .mockResolvedValueOnce(Response.json(policy))
            .mockResolvedValueOnce(Response.json(null));
        vi.stubGlobal("fetch", fetcher);
        await initializeSentry();
        expect(mocks.init).not.toHaveBeenCalled();
        await initializeSentry();
        const options = mocks.init.mock.calls[0]?.[0];
        expect(options).not.toHaveProperty("tunnel");
        expect(options).not.toHaveProperty("replaysOnErrorSampleRate");
        expect(options.tracesSampler({ name: "navigation" })).toBe(0);
        const transport = options.transport({
            url: "https://example.invalid",
            recordDroppedEvent: vi.fn(),
        });
        await sendIssue(transport);
        expect(fetcher.mock.calls.map(([url]) => url)).toEqual(
            Array(3).fill("/_core/diagnostics"),
        );
    });

    it("keeps symbolication while removing private data and ignoring unrelated failures", () => {
        const file =
            "https://private.example/_next/static/chunks/page-a24.js?private";
        const event = {
            type: undefined,
            user: { id: "private" },
            request: { data: "private" },
            extra: { token: "private" },
            exception: {
                values: [
                    {
                        type: "TypeError",
                        value: "private",
                        stacktrace: {
                            frames: [
                                {
                                    filename: file,
                                    lineno: 8,
                                    colno: 12,
                                    vars: { secret: "private" },
                                },
                            ],
                        },
                    },
                ],
            },
            debug_meta: {
                images: [
                    {
                        type: "sourcemap" as const,
                        code_file: file,
                        debug_id: "fixture",
                    },
                ],
            },
        };
        const report = applicationIssue(event, {}, "browser");
        expect(JSON.stringify(report)).not.toContain("private");
        expect(
            report?.exception?.values?.[0]?.stacktrace?.frames?.[0]?.filename,
        ).toBe("app:///_next/static/chunks/page-a24.js");
        expect(report?.debug_meta?.images?.[0]?.code_file).toBe(
            "app:///_next/static/chunks/page-a24.js",
        );

        for (const error of [
            new Error("NEXT_REDIRECT"),
            Object.assign(new Error(), { name: "ResponseAborted" }),
            Object.assign(new Error(), { code: "57014" }),
            Object.assign(new Error(), { code: "stripe_credentials" }),
            Object.assign(new Error(), { code: "provider_http_403" }),
            Object.assign(new Error(), { code: "goldapi_not_configured" }),
            new Error("Invalid API key"),
            new Error("fetch failed"),
            Object.assign(new Error("fail"), { statusCode: 409 }),
            Object.assign(new Error("outer"), {
                cause: Object.assign(new Error(), { code: "ECONNREFUSED" }),
            }),
        ])
            expect(expectedFailure(error)).toBe(true);

        const frame = event.exception.values[0]?.stacktrace.frames[0];
        if (!frame) throw new Error("Missing fixture frame");
        frame.filename = "chrome-extension://example/content.js";
        expect(applicationIssue(event, {}, "browser")).toBeNull();
        vi.stubGlobal("location", new URL("https://stash.example"));
        frame.filename = "https://custom.example/_next/static/chunks/app.js";
        expect(applicationIssue(event, {}, "browser")).toBeNull();
        frame.filename = "https://stash.example/_next/static/chunks/app.js";
        expect(applicationIssue(event, {}, "browser")).not.toBeNull();
    });
});
