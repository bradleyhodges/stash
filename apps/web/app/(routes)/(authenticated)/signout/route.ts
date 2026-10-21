import { type NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SIGNOUT_REDIRECT_PATH = "/auth?signed_out=true";
const AUTH_COOKIE_NAMES = [
    "next-auth.session-token",
    "__Secure-next-auth.session-token",
    "next-auth.callback-url",
    "__Secure-next-auth.callback-url",
    "next-auth.csrf-token",
    "__Host-next-auth.csrf-token",
];
const SESSION_COOKIE_CHUNK = /^(?:__Secure-)?next-auth\.session-token\.\d+$/;

export async function GET(request: NextRequest) {
    const response = NextResponse.redirect(
        new URL(SIGNOUT_REDIRECT_PATH, request.url),
    );

    const cookieNames = new Set(AUTH_COOKIE_NAMES);
    for (const { name } of request.cookies.getAll()) {
        if (SESSION_COOKIE_CHUNK.test(name)) cookieNames.add(name);
    }
    for (const name of cookieNames) {
        // Prefixed cookies require Secure even when expiring them.
        response.cookies.delete({
            name,
            path: "/",
            secure: name.startsWith("__Secure-") || name.startsWith("__Host-"),
        });
    }

    return response;
}
