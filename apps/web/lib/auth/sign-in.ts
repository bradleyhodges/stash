"use client";

import { signIn } from "@repo/auth/client";
import { isSecureOrigin } from "@repo/shared/secure-origin.ts";

type Credentials = {
    username: string;
    password: string;
    staySignedIn?: boolean;
};

/** Seal credentials on secure origins before handing them to the NextAuth client. */
export const signInWithPassword = async (
    credentials: Credentials,
    callbackUrl: string,
    signal?: AbortSignal,
) => {
    const options = { callbackUrl, redirect: false as const };
    signal?.throwIfAborted();
    if (!isSecureOrigin(window.location.origin))
        return signIn("credentials", { ...credentials, ...options });

    const {
        credentialRecipient,
        sealCredentials,
        signInEnvelope,
        signInPlaintextLimit,
    } = await import("@repo/shared/recovery-key-transport.ts");
    if (
        new TextEncoder().encode(JSON.stringify(credentials)).length >
        signInPlaintextLimit
    )
        throw new Error("Sign-in credentials exceed the allowed size.");

    const response = await fetch("/api/auth/credential-recipient", {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal,
    });
    if (!response.ok) throw new Error("Unable to prepare a secure sign-in.");

    const recipient = credentialRecipient.parse(await response.json());
    const sealed = signInEnvelope.parse(
        await sealCredentials("sign-in", recipient, credentials),
    );
    signal?.throwIfAborted();

    return signIn("credentials", {
        ...options,
        sealed: JSON.stringify(sealed),
    });
};
