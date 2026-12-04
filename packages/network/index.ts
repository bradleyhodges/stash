import "server-only";

import { createNetworkClient } from "./client";
import { hybridFetchTls } from "./dispatcher";

export type { ConfiguredHttpsOptions } from "./client";

const client = createNetworkClient(
    async () => {
        // Liveness and shutdown must work before credentials and database recovery.
        const { getInstanceConfig } = await import(
            "@repo/database/instance-config"
        );

        return getInstanceConfig();
    },
    undefined,
    // Redbark's public API carries bank data and supports hybrid TLS with ChaCha.
    (origin) =>
        origin === "https://api.redbark.com" ? hybridFetchTls : undefined,
);

/** Fetch using the current instance DNS policy and an absolute request/body deadline. */
export const configuredFetch = client.fetch;

/** Use the instance policy for an HTTPS SDK call, destroying its sockets on abort. */
export const withConfiguredHttpsAgent = client.withHttpsAgent;

/** Gracefully drain shared outbound connections during a worker/server shutdown. */
export const closeConfiguredNetwork = client.close;
