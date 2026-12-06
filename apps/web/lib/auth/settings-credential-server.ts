import "server-only";

import { createCredentialRecipients } from "@repo/shared/credential-recipients.ts";
import {
    settingsCredentialBodyLimit,
    settingsCredentialEnvelope,
    settingsCredentialPlaintextLimit,
} from "@repo/shared/recovery-key-transport.ts";
import { isSecureOrigin } from "@repo/shared/secure-origin.ts";
import { z } from "zod/v4";

import { readWealthJson, WealthAccessError } from "../wealth/security";
import {
    hasSettingsCredentials,
    type SettingsCredentialScope,
} from "./settings-credential-fields";

const recipients = createCredentialRecipients({ sourceLimit: 4 });
const prepareRequest = z.strictObject({
    requestCredentialRecipient: z.literal(true),
});
const sealedRequest = z.strictObject({
    sealedCredentials: settingsCredentialEnvelope,
});
const isOversized = (value: unknown): boolean =>
    Buffer.byteLength(JSON.stringify(value)) > settingsCredentialPlaintextLimit;

type SettingsMutation =
    | { body: unknown }
    | {
          recipient: NonNullable<Awaited<ReturnType<typeof recipients.issue>>>;
      };

/** Open settings credentials only for the verified browser, account and operation. */
export const readSettingsMutation = async (
    request: Request,
    actor: string,
    csrf: string,
    scope: SettingsCredentialScope,
    authorize?: (actor: string) => Promise<unknown>,
): Promise<SettingsMutation> => {
    const body = await readWealthJson(request, settingsCredentialBodyLimit);
    const prepare = prepareRequest.safeParse(body).success;
    const sealed = sealedRequest.safeParse(body);
    if (!prepare && !sealed.success) {
        if (isOversized(body))
            throw new WealthAccessError("Request is too large", 413);
        if (hasSettingsCredentials(scope, body))
            throw new WealthAccessError(
                "A secure credential exchange is required. Reload the page and try again",
                400,
            );

        return { body };
    }

    if (!isSecureOrigin(request.headers.get("origin") ?? ""))
        throw new WealthAccessError(
            "Open Stash over HTTPS or on this computer to save credentials",
            400,
        );

    await authorize?.(actor);
    const owner = `${actor}:${csrf}`;
    if (sealed.success) {
        const opened = await recipients.open(
            owner,
            scope,
            sealed.data.sealedCredentials,
        );
        if (opened.status !== "opened")
            throw new WealthAccessError(
                "The secure credential exchange is invalid or expired. Try again",
                400,
            );
        if (isOversized(opened.value))
            throw new WealthAccessError("Request is too large", 413);

        return { body: opened.value };
    }

    const recipient = await recipients.issue(
        owner,
        scope,
        request.signal,
        actor,
    );
    if (!recipient)
        throw new WealthAccessError(
            "Wait a minute before requesting another credential exchange",
            429,
        );

    return { recipient };
};
