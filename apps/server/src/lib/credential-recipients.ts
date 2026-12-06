import { createCredentialRecipients } from "@repo/shared/credential-recipients.ts";
import type { FastifyInstance } from "fastify";

/** Release outstanding credential keys when the owning Core scope closes. */
export const credentialRecipients = (
    scope: FastifyInstance,
    clock = Date.now,
) => {
    const recipients = createCredentialRecipients({ clock });
    scope.addHook("onClose", async () => recipients.close());

    return recipients;
};
