import { randomBytes } from "node:crypto";

import { createCredentialRecipients } from "@repo/shared/credential-recipients.ts";
import {
    signInEnvelope,
    signInEnvelopeBodyLimit,
} from "@repo/shared/recovery-key-transport.ts";
import { isSecureOrigin } from "@repo/shared/secure-origin.ts";
import { type NextRequest, NextResponse } from "next/server";

import { credentialSource } from "./credential-attempts";

const recipients = createCredentialRecipients({ limit: 256, sourceLimit: 8 });
const noStore = { "Cache-Control": "no-store" };
const unavailable = "Unable to prepare a secure sign-in. Try again.";

/** Use a host-only cookie to bind an unconsumed recipient to the requesting browser. */
const cookieName = (origin: string) =>
    `${origin.startsWith("https://") ? "__Host-" : ""}stash.credential`;

const browserToken = (request: NextRequest, origin: string) => {
    const value = request.cookies.get(cookieName(origin))?.value;
    return value && /^[a-zA-Z0-9_-]{43}$/.test(value) ? value : null;
};

/** Issue a one-use recipient within the per-source and process-wide limits. */
export const issueSignInRecipient = async (
    request: NextRequest,
    origin: string,
): Promise<Response> => {
    if (request.method !== "POST")
        return new Response(null, {
            status: 405,
            headers: { ...noStore, Allow: "POST" },
        });
    if (!isSecureOrigin(origin) || request.headers.get("origin") !== origin)
        return Response.json(
            { error: unavailable },
            { status: 403, headers: noStore },
        );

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
            { error: unavailable },
            {
                status: 429,
                headers: { ...noStore, "Retry-After": "60" },
            },
        );

    const response = NextResponse.json(recipient, { headers: noStore });
    response.cookies.set(cookieName(origin), owner, {
        httpOnly: true,
        sameSite: "strict",
        path: "/",
        secure: origin.startsWith("https://"),
        maxAge: 600,
    });

    return response;
};

/** Open a browser-bound submission after NextAuth validates the callback's CSRF token. */
export const openSignInCredentials = async (
    request: NextRequest,
    origin: string,
    credentials: Record<string, string> | undefined,
): Promise<unknown> => {
    const owner = browserToken(request, origin);
    if (
        !owner ||
        request.headers.get("origin") !== origin ||
        typeof credentials?.sealed !== "string" ||
        credentials.sealed.length > signInEnvelopeBodyLimit ||
        "password" in credentials ||
        "username" in credentials
    )
        throw new Error(unavailable);

    let envelope: unknown;
    try {
        envelope = JSON.parse(credentials.sealed);
    } catch {
        throw new Error(unavailable);
    }

    const parsed = signInEnvelope.safeParse(envelope);
    if (!parsed.success) throw new Error(unavailable);

    const opened = await recipients.open(
        `${origin}|${owner}`,
        "sign-in",
        parsed.data,
    );
    if (opened.status !== "opened") throw new Error(unavailable);

    return opened.value;
};
