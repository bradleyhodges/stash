import {
    fromPublicId,
    IdentifierError,
} from "@repo/database/records/identifiers";
import type {
    FastifyPluginAsync,
    FastifyRequest,
    RouteHandlerMethod,
} from "fastify";
import { z } from "zod";

import { ownedMerchantIdentity } from "./merchant.js";
import { type Logo, type LogoService, logoDomain } from "./service.js";

const query = z.strictObject({
    domain: z
        .string()
        .max(253)
        .refine((value) => logoDomain(value) !== null),
});

/** Mount behind createSessionBoundary. Browser input never includes merchant names or ingestion credentials. */
export const logoRoutes = (
    service: Pick<LogoService, "website" | "merchant">,
    options: {
        actor(request: FastifyRequest): string;
        merchantIdentity?: typeof ownedMerchantIdentity;
    },
): FastifyPluginAsync => {
    return async (app) => {
        const handler: RouteHandlerMethod = async (request, reply) => {
            reply
                .header("Cache-Control", "private, no-store")
                .header("Vary", "Cookie")
                .header("X-Content-Type-Options", "nosniff");
            const site = request.headers["sec-fetch-site"];
            if (site && site !== "same-origin" && site !== "none")
                return reply.code(403).send({ error: "Forbidden" });
            const disconnected = new AbortController();
            const abort = () => disconnected.abort();
            // Cancel external work when the page leaves and give each image a total deadline.
            request.raw.once("aborted", abort);
            reply.raw.once("close", abort);
            try {
                const signal = AbortSignal.any([
                    disconnected.signal,
                    AbortSignal.timeout(12_000),
                ]);
                let logo: Logo | null;
                if (request.routeOptions.url?.endsWith("/merchants/:id")) {
                    // Resolve identity from an owned merchant; no caller-supplied name can become an alias.
                    const params = z
                        .strictObject({ id: z.string().max(80) })
                        .safeParse(request.params);
                    if (
                        !params.success ||
                        !z.strictObject({}).safeParse(request.query).success
                    )
                        return reply
                            .code(400)
                            .send({ error: "Invalid logo request" });
                    const merchantId = fromPublicId("merchant", params.data.id);
                    const identity = await (
                        options.merchantIdentity ?? ownedMerchantIdentity
                    )(options.actor(request), merchantId, signal);
                    logo = identity
                        ? await service.merchant(identity, signal)
                        : null;
                } else {
                    const parsed = query.safeParse(request.query);
                    if (!parsed.success)
                        return reply
                            .code(400)
                            .send({ error: "Invalid logo request" });
                    logo = await service.website(parsed.data.domain, signal);
                }
                if (!logo)
                    return reply.code(404).send({ error: "Logo unavailable" });

                return reply
                    .type(logo.contentType)
                    .header("ETag", `"${logo.sha256}"`)
                    .send(logo.bytes);
            } catch (error) {
                return reply
                    .code(error instanceof IdentifierError ? 400 : 503)
                    .send({ error: "Logo unavailable" });
            } finally {
                request.raw.off("aborted", abort);
                reply.raw.off("close", abort);
            }
        };
        app.get("/logos", { handlerTimeout: 15_000 }, handler);
        app.get("/logos/merchants/:id", { handlerTimeout: 15_000 }, handler);
    };
};
