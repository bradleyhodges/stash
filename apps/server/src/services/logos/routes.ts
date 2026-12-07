import {
    fromPublicId,
    IdentifierError,
} from "@repo/shared/records/identifiers";
import type {
    FastifyPluginAsync,
    FastifyRequest,
    RouteHandlerMethod,
} from "fastify";
import { z } from "zod";
import { ownedMerchantIdentity } from "./merchant.js";
import { type Logo, type LogoService, logoDomain } from "./service.js";

const LOGO_DEADLINE_MS = 12_000;
const HANDLER_TIMEOUT_MS = 15_000;

const DOMAIN_QUERY_SCHEMA = z.strictObject({
    domain: z
        .string()
        .max(253)
        .refine((value) => logoDomain(value) !== null),
});

const MERCHANT_PARAMS_SCHEMA = z.strictObject({ id: z.string().max(80) });
const MERCHANT_QUERY_SCHEMA = z.strictObject({});

/**
 * Exposes private logo responses for a public domain or an owned merchant.
 *
 * @param service - The shared artwork lookups.
 * @param options - Session actor resolution and an optional merchant identity reader.
 *
 * @returns The logo plugin to mount behind the authenticated session boundary.
 */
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

            // Cancel provider work on disconnect or at the total image deadline
            const disconnected = new AbortController();
            const abort = (): void => disconnected.abort();
            request.raw.once("aborted", abort);
            reply.raw.once("close", abort);
            try {
                const signal = AbortSignal.any([
                    disconnected.signal,
                    AbortSignal.timeout(LOGO_DEADLINE_MS),
                ]);
                let logo: Logo | null;
                if (request.routeOptions.url?.endsWith("/merchants/:id")) {
                    // Resolve alias hints only from the current owner's stored merchant identity
                    const params = MERCHANT_PARAMS_SCHEMA.safeParse(
                        request.params,
                    );
                    if (
                        !params.success ||
                        !MERCHANT_QUERY_SCHEMA.safeParse(request.query).success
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
                    const parsed = DOMAIN_QUERY_SCHEMA.safeParse(request.query);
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
                    .header("ETag", `"${logo.sha512}"`)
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

        app.get("/logos", { handlerTimeout: HANDLER_TIMEOUT_MS }, handler);
        app.get(
            "/logos/merchants/:id",
            { handlerTimeout: HANDLER_TIMEOUT_MS },
            handler,
        );
    };
};
