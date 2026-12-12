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
    browserDiagnostics,
    serverOptions,
} from "@repo/observability/instrumentation";
import { applicationIssue, expectedFailure } from "@repo/observability/issues";

const DSN = `https://${"a".repeat(32)}@o1.ingest.us.sentry.io/1`;

afterEach(() => {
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
        expect(options?.tracesSampler({ name: "GET /api/wealth" })).toBe(1);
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
