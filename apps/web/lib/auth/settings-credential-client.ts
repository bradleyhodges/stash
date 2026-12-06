"use client";

import { isSecureOrigin } from "@repo/shared/secure-origin.ts";

import { settingsResponse } from "../notifications/settings-response";
import {
    hasSettingsCredentials,
    type SettingsCredentialScope,
} from "./settings-credential-fields";

/** Send ordinary settings directly and seal changes that contain reusable credentials. */
export const postSettingsMutation = async <T>(
    path: string,
    scope: SettingsCredentialScope,
    input: unknown,
    csrfToken: string | null,
    fallback: string,
): Promise<T> => {
    const post = (value: unknown): Promise<Response> =>
        fetch(path, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-portal-csrf-token": csrfToken ?? "",
            },
            cache: "no-store",
            redirect: "error",
            body: JSON.stringify(value),
        });

    if (!hasSettingsCredentials(scope, input))
        return settingsResponse<T>(await post(input), fallback);

    if (!isSecureOrigin(window.location.origin))
        throw new Error(
            "Open Stash over HTTPS or on this computer to save credentials.",
        );

    const {
        credentialRecipient,
        sealCredentials,
        settingsCredentialEnvelope,
        settingsCredentialPlaintextLimit,
    } = await import("@repo/shared/recovery-key-transport.ts");
    if (
        new TextEncoder().encode(JSON.stringify(input)).byteLength >
        settingsCredentialPlaintextLimit
    )
        throw new Error("These settings exceed the allowed request size.");

    const reply = await settingsResponse<unknown>(
        await post({ requestCredentialRecipient: true }),
        fallback,
    );
    let sealedCredentials: unknown;
    try {
        const recipient = credentialRecipient.parse(reply);
        sealedCredentials = settingsCredentialEnvelope.parse(
            await sealCredentials(scope, recipient, input),
        );
    } catch {
        throw new Error(
            "Unable to prepare a secure credential exchange. Try again.",
        );
    }

    return settingsResponse<T>(await post({ sealedCredentials }), fallback);
};
