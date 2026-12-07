import { randomBytes } from "node:crypto";
import type { Database } from "@repo/database";
import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import { userInStash } from "@repo/database/drizzle/schema";
import { getInstanceConfig } from "@repo/database/instance-config";
import { isSecureOrigin } from "@repo/shared/secure-origin.ts";
import type {
    GetServerSidePropsContext,
    NextApiRequest,
    NextApiResponse,
} from "next";
import { cookies, headers } from "next/headers";
import type { NextFetchEvent, NextRequest } from "next/server";
import NextAuth, {
    type DefaultSession,
    getServerSession,
    type NextAuthOptions,
    type Session as NextAuthSession,
} from "next-auth";
import withAuth, {
    type NextMiddlewareWithAuth,
    type NextRequestWithAuth,
} from "next-auth/middleware";
import CredentialsProvider, {
    type CredentialsConfig,
} from "next-auth/providers/credentials";
import { cache } from "react";
import { createCredentialAttemptLimit } from "./credential-attempts";
import {
    issueSignInRecipient,
    openSignInCredentials,
} from "./credential-transport";
import { verifyPassword } from "./crypto";
import { authenticatedUserId } from "./identity";
import { keys as env } from "./keys";
import {
    authMiddlewareRedirect,
    authOptionsForOrigin,
    authRedirect,
    authSessionCookieForRequest,
    authSessionCookieName,
    authSessionPersistence,
    canonicalAuthenticationOrigin,
    promoteSecureSessionCookies,
    resolveAuthOrigin,
} from "./origin";
import { createRestoreEpochAuth } from "./restore-epoch";
import { signInSchema } from "./schema";

type UserRow = Database["public"]["Tables"]["User"]["Row"];

export type SessionUser = Omit<UserRow, "password">;

declare module "next-auth" {
    interface Session {
        /** Keep NextAuth's default profile fields when extending the user shape. */
        user: SessionUser & DefaultSession["user"];
    }
}

const AUTH_PAGES = {
    signIn: "/auth",
} satisfies NonNullable<NextAuthOptions["pages"]>;

const CREDENTIAL_FIELDS = {
    username: {
        label: "Username",
        type: "text",
        placeholder: "jsmith",
    },
    password: { label: "Password", type: "password" },
    staySignedIn: { type: "hidden", label: "Stay signed in" },
};

const restoreEpochAuth = createRestoreEpochAuth();
const limitCredentialAttempts = createCredentialAttemptLimit();
const DUMMY_PASSWORD_HASH = `${randomBytes(16).toString("hex")}:${randomBytes(64).toString("hex")}`;

/**
 * Provide one credential verification path for protected and legacy sign-ins.
 *
 * @param open - Optional decoder for a browser-bound credential submission.
 *
 * @returns A NextAuth credentials provider using the per-process attempt limits.
 */
const credentialsProvider = (
    open?: (
        credentials: Record<string, string> | undefined,
    ) => Promise<unknown>,
): CredentialsConfig<typeof CREDENTIAL_FIELDS> =>
    CredentialsProvider({
        name: "Stash",
        credentials: {
            username: { ...CREDENTIAL_FIELDS.username },
            password: { ...CREDENTIAL_FIELDS.password },
            staySignedIn: { ...CREDENTIAL_FIELDS.staySignedIn },
        },
        /** Check credentials within the process-wide attempt limits. */
        authorize: async (
            credentials,
            request,
        ): Promise<SessionUser & { stashSessionOnly: boolean }> => {
            // Normalize the legacy form or open the protected submission before validation
            const staySignedIn = credentials?.staySignedIn;
            const input = open
                ? await open(credentials)
                : {
                      ...credentials,
                      staySignedIn:
                          staySignedIn === "false"
                              ? false
                              : staySignedIn === "true"
                                ? true
                                : staySignedIn,
                  };
            const parsed = signInSchema.safeParse(input);
            if (!parsed.success) throw new Error("Invalid credentials.");

            // Apply admission limits before the account lookup and password check
            const { username, password } = parsed.data;
            const sessionUser = await limitCredentialAttempts(
                username,
                request.headers?.["x-forwarded-for"],
                async () => {
                    const user = await getUserFromDb(username);
                    // Perform scrypt even if the account has no stored password
                    const valid = await verifyPassword(
                        password,
                        user?.password || DUMMY_PASSWORD_HASH,
                    );
                    if (!user?.password || !valid) return null;

                    const { password: _storedPassword, ...profile } = user;

                    return profile;
                },
            );
            if (!sessionUser) throw new Error("Invalid credentials.");

            return {
                ...sessionUser,
                stashSessionOnly: !parsed.data.staySignedIn,
            };
        },
    });

/** NextAuth configuration for middleware and session reads. */
export const config = {
    providers: [credentialsProvider()],
    session: {
        strategy: "jwt",
    },
    jwt: { decode: restoreEpochAuth.decode, encode: restoreEpochAuth.encode },
    pages: AUTH_PAGES,
    callbacks: {
        jwt: restoreEpochAuth.jwt,
        session: ({ session, token }): NextAuthSession => {
            const id = authenticatedUserId(token.sub);
            if (session.user) session.user.id = id ?? "";

            return session;
        },
        redirect: ({ url, baseUrl }): string => authRedirect(url, baseUrl),
    },
    secret: env().AUTH_SECRET,
} satisfies NextAuthOptions;

/**
 * Read the credential profile for an exact username.
 *
 * @param username - The validated username supplied to the credentials provider.
 *
 * @returns The account row or null when the username is unknown.
 *
 * @throws {Error} If the authentication database is unavailable.
 */
const getUserFromDb = async (username: string): Promise<UserRow | null> => {
    try {
        const result = await queryOne<{
            profile: UserRow;
        }>(
            getDatabase(),
            sql`select row_to_json(profile) as profile from ${userInStash} profile where username = ${username} limit 1`,
        );

        return result?.profile ?? null;
    } catch {
        throw new Error("User authentication is temporarily unavailable");
    }
};

/**
 * Resolve the deployment's configured public origin without using request headers.
 *
 * @returns The configured origin or an empty string when none is available.
 */
const configuredOrigin = async (): Promise<string> => {
    const instance = await getInstanceConfig();

    // Honor the explicit instance URL setting before legacy deployment variables
    return (
        instance.instance_url ||
        (process.env.STASH_INSTANCE_URL === undefined
            ? (process.env.STASH_PUBLIC_ORIGIN ??
              process.env.NEXTAUTH_URL ??
              "")
            : "")
    );
};

/** Return a deployment error without redirecting through a request-derived host. */
const missingAuthenticationOrigin = (): Response =>
    Response.json(
        { error: "Configure the application URL to enable authentication." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
    );

interface AuthRouteContext {
    params: Promise<{ nextauth: string[] }>;
}

/**
 * Dispatch an authentication request using the configured origin and cookie policy.
 *
 * @param request - The incoming NextAuth route request.
 * @param context - Resolves the requested NextAuth action.
 *
 * @returns The response from the recipient endpoint or NextAuth.
 */
const handler = async (
    request: NextRequest,
    context: AuthRouteContext,
): Promise<Response> => {
    const origin = canonicalAuthenticationOrigin(
        await configuredOrigin(),
        request.url,
        request.headers.get("host"),
        process.env.NODE_ENV === "production",
    );
    if (!origin) return missingAuthenticationOrigin();

    const { nextauth } = await context.params;
    if (nextauth.length === 1 && nextauth[0] === "credential-recipient")
        return issueSignInRecipient(request, origin);

    // Open credentials inside authorize so NextAuth checks CSRF first
    const callbackOptions =
        request.method === "POST" && isSecureOrigin(origin)
            ? {
                  ...config,
                  providers: [
                      credentialsProvider((credentials) =>
                          openSignInCredentials(request, origin, credentials),
                      ),
                  ],
              }
            : config;

    // Scope cookies to this origin and apply the preference from the signed token
    const cookieNames = request.cookies.getAll().map((cookie) => cookie.name);
    const persistence = authSessionPersistence(
        authOptionsForOrigin(callbackOptions, origin, cookieNames),
    );
    const response: Response = await NextAuth(
        request,
        context,
        persistence.options,
    );
    persistence.apply(response);

    // Promote any refreshed legacy cookie when the deployment is using HTTPS
    return origin.startsWith("https://")
        ? promoteSecureSessionCookies(response, cookieNames)
        : response;
};

export const handlers = {
    GET: handler,
    POST: handler,
};

/**
 * Check authentication and rewrite middleware redirects to the public origin.
 *
 * @param request - The incoming Next middleware request.
 * @param _event - The framework middleware event for the required signature.
 *
 * @returns The middleware result or a configuration error response.
 */
export const middleware = async (
    request: NextRequest,
    _event: NextFetchEvent,
): Promise<Awaited<ReturnType<NextMiddlewareWithAuth>>> => {
    const origin = canonicalAuthenticationOrigin(
        await configuredOrigin(),
        request.url,
        request.headers.get("host"),
        process.env.NODE_ENV === "production",
    );
    if (!origin) return missingAuthenticationOrigin();

    // NextAuth v4 types require a field that its middleware attaches at runtime
    const response = await withAuth(request as NextRequestWithAuth, {
        secret: config.secret,
        jwt: { decode: restoreEpochAuth.decode },
        pages: config.pages,
        cookies: {
            sessionToken: {
                name: authSessionCookieForRequest(
                    origin.startsWith("https://"),
                    request.cookies.getAll().map((cookie) => cookie.name),
                ),
            },
        },
    });

    // Replace the internal proxy host when NextAuth returns a sign-in redirect
    const location =
        response instanceof Response ? response.headers.get("location") : null;
    if (location && response instanceof Response) {
        response.headers.set(
            "location",
            authMiddlewareRedirect(location, request.url, origin),
        );
    }

    return response;
};

type SessionRequestArgs =
    | [GetServerSidePropsContext["req"], GetServerSidePropsContext["res"]]
    | [NextApiRequest, NextApiResponse]
    | [];

/**
 * Read the server session with the same origin, cookie and token rules as sign-in.
 *
 * @param args - An optional legacy Next.js request and response pair.
 *
 * @returns The signed session or null when no valid session is present.
 */
export const getSession = cache(
    async (...args: SessionRequestArgs): Promise<NextAuthSession | null> => {
        let origin = await configuredOrigin();
        if (!origin && process.env.NODE_ENV === "production") return null;

        // Select the existing session cookie format from the actual incoming names
        const names = args.length
            ? Object.keys(args[0].cookies)
            : (await cookies()).getAll().map((cookie) => cookie.name);
        if (!origin) {
            const secureName = authSessionCookieName(true);
            const secure = names.some(
                (name) =>
                    name === secureName || name.startsWith(`${secureName}.`),
            );

            // Server Components have no request URL, so combine the direct host with the cookie scheme
            const host = args.length
                ? args[0].headers.host
                : (await headers()).get("host");
            origin = resolveAuthOrigin(
                "",
                `${secure ? "https" : "http"}://localhost:3000`,
                host,
            );
        }

        return getServerSession(
            ...args,
            authOptionsForOrigin(config, origin, names),
        );
    },
);

export type Session = Awaited<ReturnType<typeof getSession>>;
