import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { type NextFetchEvent, NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { config, proxy } from "../../proxy";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@repo/auth", () => ({ middleware: auth }));
vi.mock("@repo/security/middleware", () => ({
    noseconeOptions: {},
    noseconeMiddleware: () => () =>
        new Response(null, {
            headers: { "X-Content-Type-Options": "nosniff" },
        }),
}));

const event = {} as NextFetchEvent;
beforeEach(() => auth.mockReset());
afterEach(() => vi.unstubAllEnvs());

describe("proxy authentication responses", () => {
    it.each([
        [undefined, undefined, null],
        ["https://example.test/1", "false", null],
        ["https://example.test/1", undefined, "js-profiling"],
        ["https://example.test/1", "true", "js-profiling"],
    ] as const)(
        "keeps monitoring private and gates profiling for DSN %s and telemetry %s",
        async (dsn, telemetry, policy) => {
            vi.stubEnv("STASH_SENTRY_APP_DSN", dsn);
            vi.stubEnv("STASH_IS_ANONYMOUS_TELEMETRY_ENABLED", telemetry);
            const url = "https://stash.test/monitoring";
            expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);

            // The old reporting path now follows the same authentication and caching rules as private pages
            const response = await proxy(new NextRequest(url), event);
            expect(auth).toHaveBeenCalledOnce();
            expect(response?.headers.get("cache-control")).toContain("private");
            expect(response?.headers.get("cache-control")).toContain(
                "no-store",
            );
            expect(response?.headers.get("document-policy")).toBe(policy);
        },
    );

    it("serves the static app manifest anonymously while protecting other JSON routes", () => {
        for (const [url, matches] of [
            ["/manifest.json", false],
            ["/manifest.json?v=1", false],
            ["/manifest.json/private", true],
            ["/api/manifest.json", true],
            ["/settings/private.json", true],
        ] as const)
            expect(unstable_doesMiddlewareMatch({ config, url })).toBe(matches);
    });

    it("admits anonymous first-run setup without dropping security or CSRF headers", async () => {
        auth.mockResolvedValue(
            NextResponse.redirect("https://stash.test/auth"),
        );
        const response = await proxy(
            new NextRequest("https://stash.test/setup?source=auth"),
            event,
        );

        expect(response?.status).toBe(200);
        expect(auth).not.toHaveBeenCalled();
        expect(response?.headers.get("location")).toBeNull();
        expect(response?.headers.get("x-middleware-next")).toBe("1");
        expect(response?.headers.get("x-content-type-options")).toBe("nosniff");
        expect(response?.headers.get("set-cookie")).toContain("csrfToken=");
    });

    it("keeps the current URL out of response headers and preserves cache variance", async () => {
        const url = "https://stash.test/api/income?view=summary";
        auth.mockResolvedValueOnce(undefined).mockResolvedValueOnce(
            NextResponse.json({}, { headers: { Vary: "Cookie" } }),
        );

        const forwarded = await proxy(new NextRequest(url), event);
        expect(forwarded?.headers.get("x-url")).toBeNull();
        expect(forwarded?.headers.get("x-middleware-request-x-url")).toBe(url);

        const response = await proxy(new NextRequest(url), event);
        expect(response?.headers.get("x-url")).toBeNull();
        expect(response?.headers.get("vary")).toBe("Cookie");
    });

    it("enforces the production baseline alongside broader policy reports", async () => {
        vi.stubEnv("NODE_ENV", "production");
        try {
            const response = await proxy(
                new NextRequest("https://stash.test/dashboard"),
                event,
            );

            expect(response?.headers.get("content-security-policy")).toContain(
                "object-src 'none'",
            );
            expect(
                response?.headers.get("content-security-policy-report-only"),
            ).toContain("script-src");
        } finally {
            vi.unstubAllEnvs();
        }
    });
    it.each(["/setup/private", "/setup-other", "/settings/application"])(
        "keeps %s protected when setup is public",
        async (path) => {
            auth.mockResolvedValue(
                NextResponse.redirect("https://stash.test/auth"),
            );
            const response = await proxy(
                new NextRequest(`https://stash.test${path}`),
                event,
            );

            expect(response?.status).toBe(307);
            expect(auth).toHaveBeenCalledOnce();
        },
    );
    it("returns JSON for sign-in redirects to a configured external origin behind a proxy", async () => {
        auth.mockResolvedValue(
            NextResponse.redirect(
                "https://public.example.test/auth?callbackUrl=%2Fapi%2Fincome",
            ),
        );
        const response = await proxy(
            new NextRequest("http://internal:3000/api/income"),
            event,
        );
        expect(response?.status).toBe(401);
        expect(response?.headers.get("location")).toBeNull();
    });
    it("lets only the exact readiness route authenticate its service token", async () => {
        auth.mockResolvedValue(
            NextResponse.redirect("https://stash.test/auth"),
        );
        const response = await proxy(
            new NextRequest("https://stash.test/health"),
            event,
        );
        expect(auth).not.toHaveBeenCalled();
        expect(response?.headers.get("x-middleware-next")).toBe("1");
        expect(response?.headers.get("x-content-type-options")).toBe("nosniff");
        for (const path of ["/healthz/private", "/healthz-other"]) {
            const denied = await proxy(
                new NextRequest(`https://stash.test${path}`),
                event,
            );
            expect(denied?.status).toBe(307);
        }
        expect(auth).toHaveBeenCalledTimes(2);
    });
    it.each(["/api/admin/settings", "/api/notifications", "/api/income"])(
        "returns a private JSON denial for %s instead of sign-in HTML",
        async (path) => {
            auth.mockResolvedValue(
                NextResponse.redirect(
                    "https://stash.test/auth?callbackUrl=test",
                ),
            );
            const response = await proxy(
                new NextRequest(`https://stash.test${path}`),
                event,
            );
            expect(response).toBeInstanceOf(Response);
            if (!(response instanceof Response))
                throw new Error("Missing response");
            expect(response.status).toBe(401);
            expect(response.headers.get("location")).toBeNull();
            expect(response.headers.get("cache-control")).toContain("no-store");
            expect(response.headers.get("x-content-type-options")).toBe(
                "nosniff",
            );
            expect(await response.json()).toEqual({
                error: "Sign in to continue",
            });
        },
    );
    it("preserves page sign-in redirects and other auth redirects", async () => {
        for (const [path, destination] of [
            ["/settings/application", "/auth"],
            ["/api/auth/callback/credentials", "/dashboard"],
            ["/api/admin/settings", "/api/auth/error?error=Configuration"],
        ]) {
            auth.mockResolvedValue(
                NextResponse.redirect(`https://stash.test${destination}`),
            );
            const response = await proxy(
                new NextRequest(`https://stash.test${path}`),
                event,
            );
            expect(response?.status).toBe(307);
            expect(response?.headers.get("location")).toBe(
                `https://stash.test${destination}`,
            );
        }
    });
    it("allows authorized API requests and public auth endpoints through", async () => {
        auth.mockResolvedValue(undefined);
        for (const path of ["/api/admin/settings", "/api/auth/session"]) {
            const response = await proxy(
                new NextRequest(`https://stash.test${path}`),
                event,
            );
            expect(response?.status).toBe(200);
            expect(response?.headers.get("x-middleware-next")).toBe("1");
        }
    });
});
