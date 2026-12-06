import "server-only";

import { createNetworkClient } from "./client";
import { chaChaTls, hybridTls, type TlsPolicy } from "./tls";

export type { ConfiguredHttpsOptions } from "./client";

// Choose from the TLS policies each exact origin supports on the shipped runtime.
const providerTls = new Map<string, TlsPolicy>([
    ["https://api.brandfetch.io", hybridTls],
    ["https://api.openai.com", hybridTls],
    ["https://api.redbark.com", hybridTls],
    ["https://api.resend.com", hybridTls],
    ["https://api.stripe.com", chaChaTls],
    ["https://api.twilio.com", hybridTls],
    ["https://brandimage.usestash.net", hybridTls],
    ["https://cdn.brandfetch.io", hybridTls],
    ["https://discord.com", hybridTls],
    ["https://fcm.googleapis.com", hybridTls],
    ["https://ingest.usestash.net", hybridTls],
    ["https://updates.push.services.mozilla.com", hybridTls],
    ["https://web.push.apple.com", chaChaTls],
    ["https://www.goldapi.io", hybridTls],
]);

const client = createNetworkClient(
    async () => {
        // Liveness and shutdown must work before credentials and database recovery.
        const { getInstanceConfig } = await import(
            "@repo/database/instance-config"
        );

        return getInstanceConfig();
    },
    undefined,
    (origin) => providerTls.get(origin),
);

/** Fetch using the current instance DNS policy and an absolute request/body deadline. */
export const configuredFetch = client.fetch;

/** Use the instance policy for an HTTPS SDK call, destroying its sockets on abort. */
export const withConfiguredHttpsAgent = client.withHttpsAgent;

/** Gracefully drain shared outbound connections during a worker/server shutdown. */
export const closeConfiguredNetwork = client.close;
