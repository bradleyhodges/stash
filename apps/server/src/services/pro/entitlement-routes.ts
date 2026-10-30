import type { FastifyPluginAsync } from "fastify";

import type { ProStatus } from "./service.js";

/** Publish only confirmed capabilities behind the current-user session boundary. */
export const entitlementRoutes =
    (pro: { getStatus(): Promise<ProStatus> }): FastifyPluginAsync =>
    async (app) => {
        app.get(
            "/pro/entitlements",
            { config: { maintenanceRead: true }, handlerTimeout: 15_000 },
            async (_request, reply) => {
                reply
                    .header("Cache-Control", "private, no-store")
                    .header("Vary", "Cookie");
                try {
                    const status = await pro.getStatus();
                    // An issue does not revoke the durable, last-confirmed identity or its features.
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
