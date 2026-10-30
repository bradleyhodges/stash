import type { Database } from "@repo/database";
import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import { userInStash } from "@repo/database/drizzle/schema";
import { getInstanceConfig } from "@repo/database/instance-config";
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
import { ZodError } from "zod";

import { verifyPassword } from "./crypto";
import { authenticatedUserId } from "./identity";
import { keys as env } from "./keys";
import {
    authMiddlewareRedirect,
    authOptionsForOrigin,
    authRedirect,
    authSessionCookieForRequest,
    authSessionCookieName,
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

/**
 * NextAuth configuration
 */
export const config = {
    providers: [
        CredentialsProvider({
            // The name to display on the sign in form (e.g. 'Sign in with...')
            name: "Stash",
            // The credentials is used to generate a suitable form on the sign in page.
            // You can specify whatever fields you are expecting to be submitted.
            // e.g. domain, username, password, 2FA token, etc.
            // You can pass any HTML attribute to the <input> tag through the object.
            credentials: {
                username: {
                    label: "Username",
                    type: "text",
                    placeholder: "jsmith",
                },
                password: { label: "Password", type: "password" },
            },
            async authorize(credentials, _req) {
                try {
                    if (!credentials?.username || !credentials?.password) {
                        throw new Error("Invalid credentials.");
                    }

                    const { username, password } =
                        signInSchema.parse(credentials);

                    let user = null;

                    // logic to verify if the user exists
                    user = (await getUserFromDb(username)) as Omit<
                        Awaited<ReturnType<typeof getUserFromDb>>,
                        "password"
                    > & {
                        password?: string | null | undefined;
                    };

                    if (!user) {
                        // No user found, so this is their first attempt to login
                        // Optionally, this is also the place you could do a user registration
                        throw new Error("Invalid credentials.");
                    }

                    // Verify the user's password
                    if (
                        !(await verifyPassword(password, user?.password ?? ""))
                    ) {
                        // No user found, so this is their first attempt to login
                        // Optionally, this is also the place you could do a user registration
                        throw new Error("Invalid credentials.");
                    }

                    // Remove the password from the user object
                    user.password = undefined;
                    delete user.password;

                    // Return the user object without the password
                    return user as unknown as SessionUser;
                } catch (error) {
                    if (error instanceof ZodError) {
                        // Return `null` to indicate that the credentials are invalid
                        throw new Error("Invalid credentials.");
                    }
                    throw error;
                }
            },
        }),
    ],
    session: {
        strategy: "jwt",
    },
    jwt: { decode: restoreEpochAuth.decode },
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

async function handler(
    request: NextRequest,
    context: { params: Promise<{ nextauth: string[] }> },
) {
    const origin = resolveAuthOrigin(
        await configuredOrigin(),
        request.url,
        request.headers.get("host"),
    );
    const cookieNames = request.cookies.getAll().map((cookie) => cookie.name);
    const response: Response = await NextAuth(
        request,
        context,
        authOptionsForOrigin(config, origin, cookieNames),
    );

    return origin.startsWith("https://")
        ? promoteSecureSessionCookies(response, cookieNames)
        : response;
}
export const handlers = {
    GET: handler,
    POST: handler,
};

export async function middleware(request: NextRequest, _event: NextFetchEvent) {
    const origin = resolveAuthOrigin(
        await configuredOrigin(),
        request.url,
        request.headers.get("host"),
    );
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
