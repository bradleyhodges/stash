import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
    init: vi.fn(),
    otel: vi.fn(),
    profiling: vi.fn(() => ({ name: "Profiling" })),
}));
vi.mock("@sentry/nextjs", () => ({ init: mock.init }));
vi.mock("@sentry/profiling-node", () => ({
    nodeProfilingIntegration: mock.profiling,
}));
vi.mock("@vercel/otel", () => ({ registerOTel: mock.otel }));

import { getCommonSentryOptions } from "@repo/observability/config";
import { initializeSentry } from "@repo/observability/instrumentation";

describe("installed Sentry SDK integration", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });
    it("enriches v11 span attributes without discarding existing attributes", () => {
        const config = getCommonSentryOptions({ app: "portal" });
        const span = config.beforeSendSpan({
            trace_id: "trace",
            span_id: "span",
            name: "operation",
            start_timestamp: 1,
            status: "ok",
            is_segment: true,
            attributes: { retained: "value" },
        });
        expect(span.attributes).toMatchObject({
            retained: "value",
            "app.name": "portal",
        });
        expect(span).not.toHaveProperty("data");
    });
    it("uses session-based profiling while retaining the configured sample rate", async () => {
        vi.stubEnv("NEXT_RUNTIME", "nodejs");
        try {
            await initializeSentry({
                app: "portal",
                defaultProfilesSampleRate: 0.2,
            });
            expect(mock.init).toHaveBeenCalledWith(
                expect.objectContaining({
                    profileSessionSampleRate: 0.2,
                    profileLifecycle: "trace",
                }),
            );
            expect(mock.init.mock.calls[0]?.[0]).not.toHaveProperty(
                "profilesSampleRate",
            );
        } finally {
            vi.unstubAllEnvs();
        }
    });
});
