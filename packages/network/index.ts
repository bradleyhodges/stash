import "server-only";

import { createNetworkClient } from "./client";
import { hybridTls } from "./tls";

export type { ConfiguredHttpsOptions } from "./client";

// These exact origins support hybrid key agreement and ChaCha on the shipped Node runtime.
const hybridOrigins = new Set([
    "https://api.brandfetch.io",
    "https://api.openai.com",
    "https://api.redbark.com",
    "https://api.resend.com",
    "https://api.twilio.com",
    "https://brandimage.usestash.net",
    "https://cdn.brandfetch.io",
    "https://discord.com",
    "https://fcm.googleapis.com",
    "https://ingest.usestash.net",
    "https://updates.push.services.mozilla.com",
    "https://www.goldapi.io",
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
    (origin) => (hybridOrigins.has(origin) ? hybridTls : undefined),
);

/** Fetch using the current instance DNS policy and an absolute request/body deadline. */
export const configuredFetch = client.fetch;

/** Use the instance policy for an HTTPS SDK call, destroying its sockets on abort. */
export const withConfiguredHttpsAgent = client.withHttpsAgent;

/** Gracefully drain shared outbound connections during a worker/server shutdown. */
export const closeConfiguredNetwork = client.close;
