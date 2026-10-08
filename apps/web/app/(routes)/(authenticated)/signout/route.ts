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

export async function GET(request: NextRequest) {
    const response = NextResponse.redirect(
        new URL(SIGNOUT_REDIRECT_PATH, request.url),
    );

    for (const cookieName of AUTH_COOKIE_NAMES) {
        response.cookies.delete(cookieName);
    }

    return response;
}
