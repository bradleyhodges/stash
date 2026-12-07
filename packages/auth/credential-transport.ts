import { randomBytes } from "node:crypto";
import { createCredentialRecipients } from "@repo/shared/credential-recipients.ts";
import {
    signInEnvelope,
    signInEnvelopeBodyLimit,
} from "@repo/shared/recovery-key-transport.ts";
import { isSecureOrigin } from "@repo/shared/secure-origin.ts";
import { type NextRequest, NextResponse } from "next/server";
import { credentialSource } from "./credential-attempts";

const RECIPIENT_LIMIT = 256;
const RECIPIENT_SOURCE_LIMIT = 8;
const COOKIE_MAX_AGE_SECONDS = 600;
const NO_STORE = { "Cache-Control": "no-store" };
const UNAVAILABLE_MESSAGE = "Unable to prepare a secure sign-in. Try again.";

const recipients = createCredentialRecipients({
    limit: RECIPIENT_LIMIT,
    sourceLimit: RECIPIENT_SOURCE_LIMIT,
});

/**
 * Issue a one-use recipient to a same-origin browser within issuance limits.
 *
 * @param request - The request that prepares a protected sign-in.
 * @param origin - The canonical origin selected by authentication.
 *
 * @returns A recipient with its browser-binding cookie, or a non-cacheable rejection.
 */
export const issueSignInRecipient = async (
    request: NextRequest,
    origin: string,
): Promise<Response> => {
    // Require a same-origin POST to issue the one-use credential recipient
    if (request.method !== "POST")
        return new Response(null, {
            status: 405,
            headers: { ...NO_STORE, Allow: "POST" },
        });
    if (!isSecureOrigin(origin) || request.headers.get("origin") !== origin)
        return Response.json(
            { error: UNAVAILABLE_MESSAGE },
            { status: 403, headers: NO_STORE },
        );

    // Reuse the browser binding across issuance attempts and enforce source limits
    const owner =
        browserToken(request, origin) ?? randomBytes(32).toString("base64url");
    const recipient = await recipients.issue(
        `${origin}|${owner}`,
        "sign-in",
        request.signal,
        credentialSource(request.headers.get("x-forwarded-for")),
    );
    if (!recipient)
        return Response.json(
            { error: UNAVAILABLE_MESSAGE },
            {
                status: 429,
                headers: { ...NO_STORE, "Retry-After": "60" },
            },
        );

    // Keep the browser binding inaccessible to script and scoped to this host
    const response = NextResponse.json(recipient, { headers: NO_STORE });
    response.cookies.set(cookieName(origin), owner, {
        httpOnly: true,
        sameSite: "strict",
        path: "/",
        secure: origin.startsWith("https://"),
        maxAge: COOKIE_MAX_AGE_SECONDS,
    });

    return response;
};

/**
 * Open a browser-bound submission after NextAuth validates its CSRF token.
 *
 * @param request - The callback request containing the binding cookie.
 * @param origin - The canonical origin selected by authentication.
 * @param credentials - The submitted form fields containing the sealed envelope.
 *
 * @returns The decoded credential payload for schema validation by the caller.
 *
 * @throws {Error} If the binding, envelope or one-use recipient is invalid.
 */
export const openSignInCredentials = async (
    request: NextRequest,
    origin: string,
    credentials: Record<string, string> | undefined,
): Promise<unknown> => {
    // Check the binding and reject mixed plaintext and sealed credential submissions
    const owner = browserToken(request, origin);
    if (
        !owner ||
        request.headers.get("origin") !== origin ||
        typeof credentials?.sealed !== "string" ||
        credentials.sealed.length > signInEnvelopeBodyLimit ||
        "password" in credentials ||
        "username" in credentials
    )
        throw new Error(UNAVAILABLE_MESSAGE);

    // Validate the envelope before consuming its one-use recipient
    let envelope: unknown;
    try {
        envelope = JSON.parse(credentials.sealed);
    } catch {
        throw new Error(UNAVAILABLE_MESSAGE);
    }

    const parsed = signInEnvelope.safeParse(envelope);
    if (!parsed.success) throw new Error(UNAVAILABLE_MESSAGE);

    // Open only a recipient belonging to this browser, origin and operation
    const opened = await recipients.open(
        `${origin}|${owner}`,
        "sign-in",
        parsed.data,
    );
    if (opened.status !== "opened") throw new Error(UNAVAILABLE_MESSAGE);

    return opened.value;
};

/**
 * Read a valid browser binding from the host-only sign-in cookie.
 *
 * @param request - The request that should carry the browser binding.
 * @param origin - Determines the secure cookie prefix.
 *
 * @returns The encoded binding or null when it is absent or malformed.
 */
const browserToken = (request: NextRequest, origin: string): string | null => {
    const value = request.cookies.get(cookieName(origin))?.value;

    return value && /^[a-zA-Z0-9_-]{43}$/.test(value) ? value : null;
};

const cookieName = (origin: string): string =>
    `${origin.startsWith("https://") ? "__Host-" : ""}stash.credential`;
