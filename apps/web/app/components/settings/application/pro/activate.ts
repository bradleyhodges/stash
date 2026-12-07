import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import { serviceHeaders, serviceJson } from "@/lib/instance-services/client";
import {
    type ProStatus,
    proStatusSchema,
} from "@/lib/instance-services/contracts";
import { ServiceRequestError } from "@/lib/instance-services/errors";

const ACTIVATION_URL = "/_core/admin/pro/activate";

const ACTIVATION_TIMEOUT_MS = 60_000;

/**
 * Seals a product key for a single activation attempt. A timeout leaves the
 * outcome uncertain, so only an administrator can authorise another attempt.
 *
 * @param productKey - Validated key to seal for this instance.
 * @param replacePending - Whether replacement was explicitly confirmed.
 * @param csrfToken - Current administrator session token.
 * @param lifetime - Cancels the request on navigation or loss of access.
 *
 * @returns The validated administrator status without credential material.
 */
export const activateInstance = async (
    productKey: string,
    replacePending: boolean,
    csrfToken: string | null,
    lifetime: AbortSignal,
): Promise<ProStatus> => {
    // Enforce the transport requirement even if the form was already open
    if (!isSecureRecoveryOrigin(location.origin))
        throw new ServiceRequestError(400, "insecure_pro_activation_transport");

    const { credentialRecipient, sealCredentials } = await import(
        "@repo/shared/recovery-key-transport.ts"
    );
    const timeout = AbortSignal.timeout(ACTIVATION_TIMEOUT_MS);
    const signal = AbortSignal.any([lifetime, timeout]);
    const headers = serviceHeaders(csrfToken);

    try {
        // Obtain a fresh recipient for this submission only
        signal.throwIfAborted();
        const recipient = await serviceJson(
            await fetch(`${ACTIVATION_URL}/recipient`, {
                method: "POST",
                signal,
                headers,
                cache: "no-store",
            }),
            credentialRecipient,
        );

        // Only the sealed envelope may cross the request boundary
        const sealed = await sealCredentials("pro-activation", recipient, {
            productKey,
            ...(replacePending ? { replacePending: true } : {}),
        });

        signal.throwIfAborted();
        return await serviceJson(
            await fetch(ACTIVATION_URL, {
                method: "POST",
                signal,
                headers,
                body: JSON.stringify(sealed),
            }),
            proStatusSchema,
        );
    } catch (cause) {
        // Preserve the server's allowlisted errors and distinguish a local deadline
        if (
            timeout.aborted &&
            !lifetime.aborted &&
            !(cause instanceof ServiceRequestError)
        )
            throw new ServiceRequestError(408, "request_timeout");

        throw cause;
    }
};
