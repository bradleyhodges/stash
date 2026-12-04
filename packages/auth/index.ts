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
import type { DefaultSession, NextAuthOptions } from "next-auth";
import NextAuth, { getServerSession } from "next-auth";
import withAuth, { type NextRequestWithAuth } from "next-auth/middleware";
import CredentialsProvider from "next-auth/providers/credentials";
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

export type SessionUser = Omit<
    Database["public"]["Tables"]["User"]["Row"],
    "password"
>;

declare module "next-auth" {
    /**
     * Returned by `auth`, `useSession`, `getSession` and received as a prop on the `SessionProvider` React Context
     */
    interface Session {
        user: SessionUser &
            /**
             * By default, TypeScript merges new interface properties and overwrites existing ones.
             * In this case, the default session user properties will be overwritten,
             * with the new ones defined above. To keep the default session user properties,
             * you need to add them back into the newly declared interface.
             */ DefaultSession["user"];
    }
}

const authPages = {
    signIn: "/auth",
} satisfies NonNullable<NextAuthOptions["pages"]>;
const restoreEpochAuth = createRestoreEpochAuth();
const limitCredentialAttempts = createCredentialAttemptLimit();
const dummyPasswordHash = `${randomBytes(16).toString("hex")}:${randomBytes(64).toString("hex")}`;

/** Use the same password check for sealed credentials and legacy HTTP sign-ins. */
const credentialsProvider = (
    open?: (
        credentials: Record<string, string> | undefined,
    ) => Promise<unknown>,
) =>
    CredentialsProvider({
        name: "Stash",
        credentials: {
            username: {
                label: "Username",
                type: "text",
                placeholder: "jsmith",
            },
            password: { label: "Password", type: "password" },
            staySignedIn: { type: "hidden", label: "Stay signed in" },
        },
        /** Check credentials within the process-wide attempt limits. */
        authorize: async (
            credentials,
            request,
        ): Promise<SessionUser & { stashSessionOnly: boolean }> => {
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

            const { username, password } = parsed.data;
            const sessionUser = await limitCredentialAttempts(
                username,
                request.headers?.["x-forwarded-for"],
                async () => {
                    const user = await getUserFromDb(username);
                    // Missing accounts and accounts without a password still perform scrypt.
                    const valid = await verifyPassword(
                        password,
                        user?.password || dummyPasswordHash,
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
    pages: authPages,
    callbacks: {
        jwt: restoreEpochAuth.jwt,
        session({ session, token }) {
            const id = authenticatedUserId(token.sub);
            if (session.user) session.user.id = id ?? "";

            return session;
        },
        redirect({ url, baseUrl }) {
            return authRedirect(url, baseUrl);
        },
    },
    secret: env().AUTH_SECRET,
} satisfies NextAuthOptions;

const getUserFromDb = async (username: string) => {
    try {
        const result = await queryOne<{
            profile: Database["public"]["Tables"]["User"]["Row"];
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
 * NextAuth handlers
 */
async function configuredOrigin(): Promise<string> {
    const instance = await getInstanceConfig();

    return (
        instance.instance_url ||
        (process.env.STASH_INSTANCE_URL === undefined
            ? (process.env.STASH_PUBLIC_ORIGIN ??
              process.env.NEXTAUTH_URL ??
              "")
            : "")
    );
}

/** Return a deployment error without redirecting through a request-derived host. */
const missingAuthenticationOrigin = (): Response =>
    Response.json(
        { error: "Configure the application URL to enable authentication." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
    );

async function handler(
    request: NextRequest,
    context: { params: Promise<{ nextauth: string[] }> },
) {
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

    // Open credentials inside authorize so NextAuth runs its CSRF check first.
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

    return origin.startsWith("https://")
        ? promoteSecureSessionCookies(response, cookieNames)
        : response;
}
export const handlers = {
    GET: handler,
    POST: handler,
};

export async function middleware(request: NextRequest, _event: NextFetchEvent) {
    const origin = canonicalAuthenticationOrigin(
        await configuredOrigin(),
        request.url,
        request.headers.get("host"),
        process.env.NODE_ENV === "production",
    );
    if (!origin) return missingAuthenticationOrigin();
    // v4 types require the nextauth field that its custom-middleware branch creates.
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
    // NextAuth middleware otherwise builds its sign-in URL from the proxy's internal host.
    const location =
        response instanceof Response ? response.headers.get("location") : null;
    if (location && response instanceof Response) {
        response.headers.set(
            "location",
            authMiddlewareRedirect(location, request.url, origin),
        );
    }

    return response;
}

/**
 * Get the server session
 */
export const getSession = cache(
    async (
        ...args:
            | [
                  GetServerSidePropsContext["req"],
                  GetServerSidePropsContext["res"],
              ]
            | [NextApiRequest, NextApiResponse]
            | []
    ) => {
        let origin = await configuredOrigin();
        if (!origin && process.env.NODE_ENV === "production") return null;

        const names = args.length
            ? Object.keys(args[0].cookies)
            : (await cookies()).getAll().map((cookie) => cookie.name);
        if (!origin) {
            const secureName = authSessionCookieName(true);
            const secure = names.some(
                (name) =>
                    name === secureName || name.startsWith(`${secureName}.`),
            );
            // Server components have no request URL. Cookie selection uses only
            // actual cookie names; forwarded scheme/host headers are never trusted.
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
