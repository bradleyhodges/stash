import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { NextApiRequest, NextApiResponse } from "next";
import { NextRequest } from "next/server";
import NextAuth, { type NextAuthOptions } from "next-auth";
import { encode, getToken } from "next-auth/jwt";
import withAuth, { type NextRequestWithAuth } from "next-auth/middleware";
import CredentialsProvider from "next-auth/providers/credentials";
import {
    authMiddlewareRedirect,
    authOptionsForOrigin,
    authRedirect,
    authSessionCookieForRequest,
    authSessionPersistence,
    canonicalAuthenticationOrigin,
    configuredAuthOrigin,
    promoteSecureSessionCookies,
    resolveAuthOrigin,
} from "../origin";
import { createRestoreEpochAuth } from "../restore-epoch";

const secret = randomBytes(32).toString("hex");
const base: NextAuthOptions = {
    secret,
    logger: { error() {}, warn() {}, debug() {} },
    session: { strategy: "jwt" },
    providers: [
        CredentialsProvider({
            credentials: { password: { label: "Password", type: "password" } },
            authorize: async (credentials) =>
                credentials?.password === "fixture-valid"
                    ? { id: "fixture-user", name: "Fixture" }
                    : null,
        }),
    ],
};

test("production auth requires a configured origin and development permits the local origin", () => {
    const request = "http://localhost:3000/api/auth/session";
    assert.equal(
        canonicalAuthenticationOrigin("", request, "localhost:3000", true),
        null,
    );
    assert.equal(
        canonicalAuthenticationOrigin("", request, "localhost:3000", false),
        "http://localhost:3000",
    );
    assert.equal(
        canonicalAuthenticationOrigin(
            "https://stash.example.test",
            request,
            "localhost:3000",
            true,
        ),
        "https://stash.example.test",
    );
});

test("session cookie expiration follows signed persistence while retaining cookie cleanup", async () => {
    const session = authSessionPersistence(base);
    const remembered = authSessionPersistence(base);
    await Promise.all([
        session.options.jwt?.encode?.({
            secret,
            token: { stashSessionOnly: true },
        }),
        remembered.options.jwt?.encode?.({ secret, token: {} }),
    ]);
    const response = new Response();
    const cookie =
        "__Secure-next-auth.session-token.0=fixture; Expires=Wed, 01 Jan 2031 00:00:00 GMT; Path=/; HttpOnly; Secure";
    const cleanup = "__Secure-next-auth.session-token.1=; Max-Age=0; Path=/";
    const csrf = "__Host-next-auth.csrf-token=fixture; Path=/";
    for (const header of [cookie, cleanup, csrf])
        response.headers.append("set-cookie", header);
    assert.equal(
        remembered.apply(response.clone()).headers.getSetCookie()[0],
        cookie,
    );
    assert.deepEqual(session.apply(response).headers.getSetCookie(), [
        "__Secure-next-auth.session-token.0=fixture; Path=/; HttpOnly; Secure",
        cleanup,
        csrf,
    ]);
});

interface AuthResponse {
    status: number;
    body: Record<string, unknown>;
    headers: Map<string, string | string[] | number>;
    cookies: string[];
    jar: Record<string, string>;
}

/**
 * Exercise the real NextAuth handler with an in-memory request and response.
 *
 * @param origin - The configured public origin.
 * @param action - The NextAuth action path segments.
 * @param body - The optional POST form fields.
 * @param cookieJar - The cookies submitted by the fixture browser.
 * @param cookieNames - The cookie names used for session selection.
 * @param options - The authentication configuration under test.
 *
 * @returns The response body, headers and parsed cookies.
 */
const authRequest = async (
    origin: string,
    action: string[],
    body?: Record<string, string>,
    cookieJar: Record<string, string> = {},
    cookieNames: string[] = Object.keys(cookieJar),
    options: NextAuthOptions = base,
): Promise<AuthResponse> => {
    // Capture response values without opening a listening socket
    const headers = new Map<string, string | string[] | number>();
    let responseBody: unknown;
    const response = {
        statusCode: 200,
        status(value: number) {
            this.statusCode = value;

            return this;
        },
        getHeader(name: string) {
            return headers.get(name.toLowerCase());
        },
        setHeader(name: string, value: string | string[] | number) {
            headers.set(name.toLowerCase(), value);

            return this;
        },
        json(value: unknown) {
            responseBody = value;

            return this;
        },
        send(value: unknown) {
            responseBody = value;

            return this;
        },
        end() {
            return this;
        },
    };

    // Preserve the internal proxy host separately from the configured public origin
    const request = {
        method: body ? "POST" : "GET",
        query: { nextauth: action },
        body,
        cookies: cookieJar,
        headers: {
            host: "internal:3000",
            "x-forwarded-host": "attacker.test",
            "x-forwarded-proto": "http",
        },
    };
    await NextAuth(
        request as unknown as NextApiRequest,
        response as unknown as NextApiResponse,
        authOptionsForOrigin(options, origin, cookieNames),
    );

    // Parse the returned Set-Cookie headers for subsequent fixture requests
    const rawCookies = headers.get("set-cookie");
    const cookies = Array.isArray(rawCookies) ? rawCookies : [];
    const jar = Object.fromEntries(
        cookies.map((cookie) => {
            const value = cookie.split(";", 1)[0];
            const index = value.indexOf("=");

            return [
                value.slice(0, index),
                decodeURIComponent(value.slice(index + 1)),
            ];
        }),
    );

    return {
        status: response.statusCode,
        body: responseBody as Record<string, unknown>,
        headers,
        cookies,
        jar,
    };
};

test("real credential sign-in stamps restore epoch and session refresh plus proxy reject old same-secret cookies", async () => {
    let epoch: string | null = null;
    let unavailable = false;
    const auth = createRestoreEpochAuth(async () => {
        if (unavailable) throw new Error("private database diagnostic");
        return epoch;
    });
    const options: NextAuthOptions = {
        ...base,
        jwt: { decode: auth.decode, encode: auth.encode },
        callbacks: { jwt: auth.jwt },
    };
    const origin = "https://stash.example.test";
    const request = (
        action: string[],
        body?: Record<string, string>,
        jar: Record<string, string> = {},
    ) => authRequest(origin, action, body, jar, Object.keys(jar), options);
    const cookieName = "__Secure-next-auth.session-token";
    const old = await encode({
        secret,
        token: { sub: "existing-user", name: "Existing" },
    });
    assert.equal(
        (await request(["session"], undefined, { [cookieName]: old })).body
            .user !== undefined,
        true,
    );
    epoch = randomUUID();
    const rejected = await request(["session"], undefined, {
        [cookieName]: old,
    });
    assert.deepEqual(rejected.body, {});
    assert.equal(rejected.jar[cookieName], "");
    const proxy = async (token: string) =>
        withAuth(
            new NextRequest(`${origin}/dashboard`, {
                headers: { cookie: `${cookieName}=${token}` },
            }) as NextRequestWithAuth,
            {
                secret,
                pages: { signIn: "/auth" },
                jwt: { decode: auth.decode },
                cookies: { sessionToken: { name: cookieName } },
            },
        );
    const assertSignInRedirect = async (token: string) => {
        const response = await proxy(token);
        assert.ok(response);
        const location = response.headers.get("location");
        assert.ok(location);
        assert.equal(new URL(location).pathname, "/auth");
    };
    await assertSignInRedirect(old);
    const csrf = await request(["csrf"]);
    const signedIn = await request(
        ["callback", "credentials"],
        {
            csrfToken: String(csrf.body.csrfToken),
            password: "fixture-valid",
            callbackUrl: `${origin}/dashboard`,
            json: "true",
        },
        csrf.jar,
    );
    const signed = signedIn.jar[cookieName];
    assert.ok(signed);
    assert.match(signed, /^stash-session\.v2\./);
    assert.equal(
        (await auth.decode({ secret, token: signed }))?.stashRestoreEpoch,
        epoch,
    );
    assert.equal(await proxy(signed), undefined);
    const refreshed = await request(["session"], undefined, signedIn.jar);
    assert.match(refreshed.jar[cookieName], /^stash-session\.v2\./);
    assert.equal(
        (await auth.decode({ secret, token: refreshed.jar[cookieName] }))
            ?.stashRestoreEpoch,
        epoch,
    );
    unavailable = true;
    assert.deepEqual(
        (await request(["session"], undefined, signedIn.jar)).body,
        {},
    );
    await assertSignInRedirect(signed);
    await assert.rejects(
        request(
            ["callback", "credentials"],
            {
                csrfToken: String(csrf.body.csrfToken),
                password: "fixture-valid",
                callbackUrl: `${origin}/dashboard`,
                json: "true",
            },
            csrf.jar,
        ),
        {
            name: "RestoreEpochUnavailableError",
            message: "Authentication is temporarily unavailable",
        },
    );
});

test("configured origins reject unsafe URLs and callbacks stay on the exact chosen origin", () => {
    assert.equal(
        resolveAuthOrigin("", "http://localhost:3000/api/auth/session"),
        "http://localhost:3000",
    );
    assert.equal(
        resolveAuthOrigin(
            "https://stash.example.test/",
            "http://internal:3000/api/auth",
        ),
        "https://stash.example.test",
    );
    for (const value of [
        "invalid",
        "javascript:alert(1)",
        "https://name:secret@example.test",
        "https://example.test/path",
        "https://example.test/?query",
        "https://example.test/#fragment",
    ])
        assert.throws(() => configuredAuthOrigin(value));
    assert.equal(
        authRedirect("/dashboard", "https://stash.example.test"),
        "https://stash.example.test/dashboard",
    );
    for (const value of [
        "https://attacker.test",
        "//attacker.test",
        "https://localhost",
        "https://user@stash.example.test/",
    ])
        assert.equal(
            authRedirect(value, "https://stash.example.test"),
            "https://stash.example.test",
        );
});

test("standalone bind addresses use the validated direct Host authority", () => {
    const requestUrl = "http://0.0.0.0:3000/api/auth/providers";
    assert.equal(
        resolveAuthOrigin("", requestUrl, "localhost:3000"),
        "http://localhost:3000",
    );
    assert.equal(
        resolveAuthOrigin("", requestUrl, "[::1]:3000"),
        "http://[::1]:3000",
    );
    assert.equal(
        resolveAuthOrigin(
            "https://public.example.test",
            requestUrl,
            "attacker.test",
        ),
        "https://public.example.test",
    );
    for (const host of [
        "",
        "user:pass@host",
        "host/path",
        "host\\path",
        "host?query",
        "host#hash",
        " host",
        "host ",
        "host\tname",
        "host:99999",
        "host:bad",
        "[::1",
        "host:80:90",
    ])
        assert.throws(() => resolveAuthOrigin("", requestUrl, host));
});

test("middleware keeps the intended callback path without trusting foreign callback origins", () => {
    for (const callback of [
        "/settings/application?tab=network",
        "http://internal:3000/settings/application?tab=network",
    ]) {
        const location = `http://internal:3000/auth?${new URLSearchParams({ callbackUrl: callback })}`;
        const result = new URL(
            authMiddlewareRedirect(
                location,
                "http://internal:3000/settings/application",
                "https://public.example.test",
            ),
        );
        assert.equal(result.origin, "https://public.example.test");
        assert.equal(
            result.searchParams.get("callbackUrl"),
            "https://public.example.test/settings/application?tab=network",
        );
    }
    const foreign = authMiddlewareRedirect(
        "http://internal:3000/auth?callbackUrl=https%3A%2F%2Fattacker.test%2F",
        "http://internal:3000/settings",
        "https://public.example.test",
    );
    assert.equal(
        new URL(foreign).searchParams.get("callbackUrl"),
        "https://public.example.test",
    );
    const doubleSlash = new URL(
        authMiddlewareRedirect(
            "http://internal:3000/auth?callbackUrl=http%3A%2F%2Finternal%3A3000%2F%2Fattacker.test%2F",
            "http://internal:3000/settings",
            "https://public.example.test",
        ),
    );
    assert.equal(
        doubleSlash.searchParams.get("callbackUrl"),
        "https://public.example.test//attacker.test/",
    );
});

test("NextAuth provider URLs and secure cookies use request-scoped canonical origins concurrently", async () => {
    const original = process.env.NEXTAUTH_URL;
    process.env.NEXTAUTH_URL = "http://legacy.invalid:3000";
    try {
        const [https, local] = await Promise.all([
            authRequest("https://stash.example.test", ["providers"]),
            authRequest("http://localhost:3000", ["providers"]),
        ]);
        const secureProvider = https.body.credentials as {
            signinUrl: string;
            callbackUrl: string;
        };
        const localProvider = local.body.credentials as {
            signinUrl: string;
            callbackUrl: string;
        };
        assert.equal(
            secureProvider.signinUrl,
            "https://stash.example.test/api/auth/signin/credentials",
        );
        assert.equal(
            secureProvider.callbackUrl,
            "https://stash.example.test/api/auth/callback/credentials",
        );
        assert.equal(
            localProvider.callbackUrl,
            "http://localhost:3000/api/auth/callback/credentials",
        );
        const [secureCsrf, localCsrf] = await Promise.all([
            authRequest("https://stash.example.test", ["csrf"]),
            authRequest("http://localhost:3000", ["csrf"]),
        ]);
        assert.ok(
            secureCsrf.cookies.some(
                (cookie) =>
                    cookie.startsWith("__Host-next-auth.csrf-token=") &&
                    cookie.includes("; Secure"),
            ),
        );
        assert.ok(
            localCsrf.cookies.some(
                (cookie) =>
                    cookie.startsWith("next-auth.csrf-token=") &&
                    !cookie.includes("; Secure"),
            ),
        );
        assert.equal(process.env.NEXTAUTH_URL, "http://legacy.invalid:3000");
    } finally {
        if (original === undefined) delete process.env.NEXTAUTH_URL;
        else process.env.NEXTAUTH_URL = original;
    }
});

test("credential callback and errors use the public URL and produce secure session cookies", async () => {
    const origin = "https://stash.example.test";
    const csrf = await authRequest(origin, ["csrf"]);
    const body = {
        csrfToken: String(csrf.body.csrfToken),
        password: "fixture-valid",
        callbackUrl: `${origin}/dashboard`,
        json: "true",
    };
    const accepted = await authRequest(
        origin,
        ["callback", "credentials"],
        body,
        csrf.jar,
    );
    assert.equal(accepted.body.url, `${origin}/dashboard`);
    assert.ok(
        accepted.cookies.some(
            (cookie) =>
                cookie.startsWith("__Secure-next-auth.session-token=") &&
                cookie.includes("; Secure") &&
                cookie.includes("; HttpOnly"),
        ),
    );
    const denied = await authRequest(
        origin,
        ["callback", "credentials"],
        { ...body, password: "fixture-invalid" },
        csrf.jar,
    );
    assert.equal(denied.status, 401);
    assert.match(
        String(denied.body.url),
        /^https:\/\/stash\.example\.test\/api\/auth\/error\?/,
    );
    const session = await authRequest(
        origin,
        ["session"],
        undefined,
        accepted.jar,
    );
    assert.equal((session.body.user as { name: string }).name, "Fixture");
});

test("existing signed legacy cookies remain readable and refresh to secure names", async () => {
    const token = await encode({
        secret,
        token: { sub: "existing-user", name: "Existing" },
    });
    const legacyName = "next-auth.session-token";
    const secureName = "__Secure-next-auth.session-token";
    const jar = { [legacyName]: token };
    const selected = authSessionCookieForRequest(true, Object.keys(jar));
    assert.equal(selected, legacyName);
    assert.equal(
        (
            await getToken({
                req: { headers: {}, cookies: jar } as unknown as NextApiRequest,
                secret,
                cookieName: selected,
            })
        )?.sub,
        "existing-user",
    );
    const session = await authRequest(
        "https://stash.example.test",
        ["session"],
        undefined,
        jar,
    );
    assert.equal((session.body.user as { name: string }).name, "Existing");
    const response = new Response(null);
    for (const cookie of session.cookies)
        response.headers.append("set-cookie", cookie);
    promoteSecureSessionCookies(response, Object.keys(jar));
    const emitted = response.headers.getSetCookie();
    assert.ok(
        emitted.some(
            (cookie) =>
                cookie.startsWith(`${secureName}=`) &&
                cookie.includes("; Secure"),
        ),
    );
    assert.ok(
        emitted.some((cookie) =>
            cookie.startsWith(`${legacyName}=; Max-Age=0`),
        ),
    );
    assert.equal(
        authSessionCookieForRequest(true, [legacyName, secureName]),
        secureName,
    );
    assert.equal(
        authSessionCookieForRequest(true, [
            `${legacyName}.0`,
            `${legacyName}.1`,
        ]),
        legacyName,
    );
    const forged = await authRequest(
        "https://stash.example.test",
        ["session"],
        undefined,
        { [legacyName]: "forged" },
    );
    assert.deepEqual(forged.body, {});
});

test("signout clears both cookie formats so legacy sessions cannot reappear", async () => {
    const origin = "https://stash.example.test";
    const token = await encode({
        secret,
        token: { sub: "existing-user", name: "Existing" },
    });
    const legacyName = "next-auth.session-token";
    const secureName = "__Secure-next-auth.session-token";
    const csrf = await authRequest(origin, ["csrf"]);
    const jar: Record<string, string> = {
        ...csrf.jar,
        [secureName]: token,
        [`${legacyName}.0`]: token.slice(0, 40),
        [`${legacyName}.1`]: token.slice(40),
    };
    const signedOut = await authRequest(
        origin,
        ["signout"],
        { csrfToken: String(csrf.body.csrfToken), json: "true" },
        jar,
    );
    const response = new Response(null);
    for (const cookie of signedOut.cookies)
        response.headers.append("set-cookie", cookie);
    promoteSecureSessionCookies(response, Object.keys(jar));
    const emitted = response.headers.getSetCookie();
    for (const name of [secureName, `${legacyName}.0`, `${legacyName}.1`]) {
        assert.ok(
            emitted.some(
                (cookie) =>
                    cookie.startsWith(`${name}=`) &&
                    cookie.includes("Max-Age=0"),
            ),
            `${name} is expired on signout`,
        );
    }
    for (const cookie of emitted) {
        const name = cookie.slice(0, cookie.indexOf("="));
        if (cookie.includes("Max-Age=0")) delete jar[name];
    }
    const session = await authRequest(origin, ["session"], undefined, jar);
    assert.deepEqual(session.body, {});
});
