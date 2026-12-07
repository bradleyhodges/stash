import { createCredentialRecipients } from "@repo/shared/credential-recipients.ts";
import type { FastifyInstance } from "fastify";

/**
 * Creates a registry whose outstanding credential keys are released when Core closes the scope.
 *
 * @param scope - The Fastify scope that owns the registry.
 * @param clock - The timestamp source used to check expiry.
 *
 * @returns The recipient registry for the scope's credential routes.
 */
export const credentialRecipients = (
    scope: FastifyInstance,
    clock: () => number = Date.now,
): ReturnType<typeof createCredentialRecipients> => {
    const recipients = createCredentialRecipients({ clock });
    scope.addHook("onClose", async () => recipients.close());

    return recipients;
};
