import type { Database } from "@repo/database";
import { createSupabaseServiceClient } from "@repo/database";
import type {
    GetServerSidePropsContext,
    NextApiRequest,
    NextApiResponse,
} from "next";
import type { DefaultSession, NextAuthOptions } from "next-auth";
import NextAuth, { getServerSession } from "next-auth";
import withAuth from "next-auth/middleware";
import CredentialsProvider from "next-auth/providers/credentials";
import { cache } from "react";
import { ZodError } from "zod";
import { verifyPassword } from "./crypto";
import { authenticatedUserId } from "./identity";
import { keys as env } from "./keys";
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

const isAllowedLocalRedirect = (url: URL) =>
    url.hostname === "localhost" || url.hostname.endsWith(".localhost");

const getRedirectUrl = (url: string, baseUrl: string) => {
    try {
        const redirectUrl = url.startsWith("/")
            ? new URL(url, baseUrl)
            : new URL(url);

        if (
            redirectUrl.origin === new URL(baseUrl).origin ||
            isAllowedLocalRedirect(redirectUrl)
        ) {
            return redirectUrl.toString();
        }
    } catch {
        // Invalid callback URLs fall through to NextAuth's configured base URL.
    }

    return baseUrl;
};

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
    pages: authPages,
    callbacks: {
        jwt({ token, user }) {
            if (user) token.sub = authenticatedUserId(user.id) ?? undefined;
            return token;
        },
        session({ session, token }) {
            const id = authenticatedUserId(token.sub);
            if (session.user) session.user.id = id ?? "";
            return session;
        },
        redirect({ url, baseUrl }) {
            return getRedirectUrl(url, baseUrl);
        },
    },
    secret: env().AUTH_SECRET,
} satisfies NextAuthOptions;

const getUserFromDb = async (username: string) => {
    // Create a Supabase service client
    const supabase = await createSupabaseServiceClient();

    // Fetch the user from the database using their username
    const { data, error } = await supabase
        .from("User")
        .select("*")
        .eq("username", username)
        .single();

    // Check if we received an error
    if (error && error.code !== "PGRST116") {
        throw new Error(`Failed to fetch user from database: ${error.message}`);
    }

    // Check if we received any data
    if (!data) {
        return null;
    }

    // Return the user data
    return data;
};

/**
 * NextAuth handlers
 */
const handler = NextAuth(config);
export const handlers = {
    GET: handler,
    POST: handler,
};

export const middleware = withAuth({
    secret: config.secret,
    pages: config.pages,
});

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
        return getServerSession(...args, config);
    },
);

export type Session = Awaited<ReturnType<typeof getSession>>;
