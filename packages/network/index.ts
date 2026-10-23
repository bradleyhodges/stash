import "server-only";
import { getInstanceConfig } from "@repo/database/instance-config";
import { createNetworkClient } from "./client";

export type { ConfiguredHttpsOptions } from "./client";

const client = createNetworkClient(getInstanceConfig);

/** Fetch using the current instance DNS policy and an absolute request/body deadline. */
export const configuredFetch = client.fetch;

/** Use the instance policy for an HTTPS SDK call, destroying its sockets on abort. */
export const withConfiguredHttpsAgent = client.withHttpsAgent;

/** Gracefully drain shared outbound connections during a worker/server shutdown. */
export const closeConfiguredNetwork = client.close;
