import type { FastifyPluginAsync } from "fastify";
import type { ProStatus } from "./service.js";

const HANDLER_TIMEOUT_MS = 15_000;

/**
 * Exposes confirmed Pro features behind the current-user session boundary.
 *
 * @param pro - The adapter supplying the last confirmed entitlement state.
 *
 * @returns The Fastify plugin for the private entitlement endpoint.
 */
export const entitlementRoutes =
    (pro: { getStatus(): Promise<ProStatus> }): FastifyPluginAsync =>
    async (app) => {
        app.get(
            "/pro/entitlements",
            {
                config: { maintenanceRead: true },
                handlerTimeout: HANDLER_TIMEOUT_MS,
            },
            async (_request, reply) => {
                reply
                    .header("Cache-Control", "private, no-store")
                    .header("Vary", "Cookie");

                try {
                    const status = await pro.getStatus();

                    // Retain the last confirmed features while Pro is reporting an issue
                    return {
                        confirmed: status.instanceId !== null,
                        features: [...status.features],
                    };
                } catch {
                    return reply.code(503).send({
                        error: "Pro status is temporarily unavailable",
                    });
                }
            },
        );
    };
