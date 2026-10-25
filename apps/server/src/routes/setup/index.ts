/**
 * Setup routes - Check if Stash has been configured
 */

import type { FastifyPluginAsync } from "fastify";

export const setupRoutes: FastifyPluginAsync = async (server) => {
    server.get("/status", async (_request, reply) => {
        // TODO: Actually implement this
        return reply.status(200).send({
            status: "ok",
            message: "Stash is configured",
        });
    });
};
