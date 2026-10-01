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
import { keys as env } from "./keys";
import { verifyPassword } from "./crypto";
import { signInSchema } from "./schema";
import { ZodError } from "zod";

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
            name: 'Stash',
            // The credentials is used to generate a suitable form on the sign in page.
            // You can specify whatever fields you are expecting to be submitted.
            // e.g. domain, username, password, 2FA token, etc.
            // You can pass any HTML attribute to the <input> tag through the object.
            credentials: {
                username: { label: "Username", type: "text", placeholder: "jsmith" },
                password: { label: "Password", type: "password" }
            },
            async authorize(credentials, req) {
                try {
                if (!credentials?.username || !credentials?.password) {
                    throw new Error("Invalid credentials.")
                }

                const { username, password } = signInSchema.parse(credentials)

              let user = null
       
              // logic to verify if the user exists
              user = await getUserFromDb(credentials.username)
       
              if (!user) {
                // No user found, so this is their first attempt to login
                // Optionally, this is also the place you could do a user registration
                throw new Error("Invalid credentials.")
              }

              // Verify the user's password
              if (!await verifyPassword(credentials?.password, user?.passwordHash)) {
                    // No user found, so this is their first attempt to login
                    // Optionally, this is also the place you could do a user registration
                    throw new Error("Invalid credentials.")
              }
 
              // return user object with their profile data
              return user
      
            } catch (error) {
                if (error instanceof ZodError) {
                  // Return `null` to indicate that the credentials are invalid
                  throw new Error("Invalid credentials.")
                }
                throw error
              }
            }
          })
        
    ],

    session: {
        strategy: "jwt",
    },

    pages: authPages,

    callbacks: {
        redirect({ url, baseUrl }) {
            return getRedirectUrl(url, baseUrl);
        },
    },
    secret: env().AUTH_SECRET,
} satisfies NextAuthOptions;


const getUserFromDb = async (username: string) => {
    return {
        id: username,
        username: username,
        name: username,
        email: "user@example.com",
        passwordHash: "1234567890"
    }
}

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
