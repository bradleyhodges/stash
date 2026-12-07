import "server-only";

import { createNetworkClient } from "./client";
import { chaChaTls, hybridTls, type TlsPolicy } from "./tls";

export type { ConfiguredHttpsOptions } from "./client";

// Match exact origins to the TLS policies they support on the shipped runtime
const PROVIDER_TLS = new Map<string, TlsPolicy>([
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
        // Defer database access so import and shutdown work during recovery
        const { getInstanceConfig } = await import(
            "@repo/database/instance-config"
        );

        return getInstanceConfig();
    },
    undefined,
    (origin) => PROVIDER_TLS.get(origin),
);

/** Fetch using the current instance DNS policy and an absolute request/body deadline. */
export const configuredFetch = client.fetch;

/** Use the instance policy for an HTTPS SDK call, destroying its sockets on abort. */
export const withConfiguredHttpsAgent = client.withHttpsAgent;

/** Gracefully drain shared outbound connections during a worker/server shutdown. */
export const closeConfiguredNetwork = client.close;
