import { DomainError } from "@repo/database/query";
import {
    privateWealthCommand,
    publicWealthResult,
} from "@repo/database/records/wire/wealth";
import { PropertyAutomationAuthorizationError } from "@repo/database/wealth/property-automation";
import { writeWealth } from "@repo/database/wealth/write";
import { IdentifierError } from "@repo/shared/records/identifiers";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";

import { requestLifetime } from "../../lib/request-lifetime.js";
import { withDeadline } from "../pro/deadline.js";
import { ProError } from "../pro/errors.js";
import type { createProService } from "../pro/service.js";
import { reportPropertyFailure } from "./logging.js";

type Pro = Pick<
    ReturnType<typeof createProService>,
    "propertySearch" | "refreshEntitlement"
>;
const querySchema = z.strictObject({
    query: z
        .string()
        .trim()
        .min(3)
        .max(160)
        .regex(/^[^\p{Cc}\p{Cf}]+$/u),
});
const denied = new Set([
    "not_activated",
    "invalid_credentials",
    "invalid_license",
    "license_revoked",
]);

/** Mount only inside the signed-in session boundary, which enforces origin and CSRF on writes. */
export const propertyRoutes =
    (
        pro: Pro,
        options: {
            actor(request: FastifyRequest): string;
            write?: typeof writeWealth;
        },
    ): FastifyPluginAsync =>
    async (app) => {
        app.addHook("onRequest", async (_request, reply) => {
            reply
                .header("Cache-Control", "private, no-store")
                .header("Vary", "Cookie")
                .header("X-Content-Type-Options", "nosniff");
        });

        app.get(
            "/properties/search",
            { handlerTimeout: 15000 },
            async (request, reply) => {
                const parsed = querySchema.safeParse(request.query);
                if (!parsed.success)
                    return reply.code(400).send({
                        error: "Enter at least three characters of the address.",
                    });
                const site = request.headers["sec-fetch-site"];
                if (site && site !== "same-origin" && site !== "none")
                    return reply.code(403).send({ error: "Forbidden" });
                const lifetime = requestLifetime(request, reply, {
                    timeoutMs: 15000,
                    onTimeout: () => {
                        reportPropertyFailure(
                            "search",
                            new ProError("request_timeout"),
                            { status: 503 },
                        );
                        void reply.code(503).send({
                            error: "Address search is temporarily unavailable. You can enter the address manually.",
                        });
                    },
                });
                try {
                    return await withDeadline(
                        (signal) =>
                            pro.propertySearch(parsed.data.query, signal),
                        lifetime.signal,
                        12000,
                    );
                } catch (error) {
                    if (reply.sent) return reply;
                    const requiresPro =
                        error instanceof ProError && denied.has(error.code);
                    const status = requiresPro
                        ? 403
                        : error instanceof ProError &&
                            error.code === "rate_limited"
                          ? 429
                          : 503;
                    reportPropertyFailure("search", error, {
                        status,
                        signal: lifetime.signal,
                    });
                    return reply
                        .code(
                            requiresPro
                                ? 403
                                : error instanceof ProError &&
                                    error.code === "rate_limited"
                                  ? 429
                                  : 503,
                        )
                        .send({
                            error: requiresPro
                                ? "An active Stash Pro subscription is required to search addresses."
                                : "Address search is temporarily unavailable. You can enter the address manually.",
                        });
                } finally {
                    lifetime.cleanup();
                }
            },
        );

        app.post(
            "/properties/command",
            { bodyLimit: 65536, handlerTimeout: 45000 },
            async (request, reply) => {
                const parsed = wealthCommandSchema.safeParse(request.body);
                if (
                    !parsed.success ||
                    (parsed.data.action !== "asset.create" &&
                        parsed.data.action !== "asset.update") ||
                    parsed.data.asset.kind !== "property"
                )
                    return reply.code(400).send({
                        error: "Check the property details and try again.",
                    });
                const lifetime = requestLifetime(request, reply, {
                    timeoutMs: 45000,
                    onTimeout: () => {
                        reportPropertyFailure(
                            "save",
                            new ProError("request_timeout"),
                            { status: 503 },
                        );
                        void reply.code(503).send({
                            error: "The property could not be saved. Try again shortly.",
                        });
                    },
                });
                try {
                    const user = options.actor(request);
                    const command = privateWealthCommand(parsed.data);
                    const write = options.write ?? writeWealth;
                    lifetime.signal.throwIfAborted();
                    let result: Awaited<ReturnType<typeof writeWealth>>;
                    try {
                        // Unchanged settings and opt-out never depend on the paid provider being reachable.
                        result = await write(user, command);
                    } catch (error) {
                        if (
                            !(
                                error instanceof
                                PropertyAutomationAuthorizationError
                            )
                        )
                            throw error;
                        await withDeadline(
                            (signal) => pro.refreshEntitlement(signal),
                            lifetime.signal,
                            12000,
                        );
                        lifetime.signal.throwIfAborted();
                        result = await write(user, command, {
                            allowPropertyAutomation: true,
                        });
                    }

                    if (reply.sent) return reply;

                    return publicWealthResult(parsed.data, result);
                } catch (error) {
                    if (reply.sent) return reply;
                    reportPropertyFailure("save", error, {
                        status:
                            error instanceof DomainError
                                ? error.status
                                : error instanceof IdentifierError
                                  ? 400
                                  : error instanceof ProError &&
                                      denied.has(error.code)
                                    ? 403
                                    : 503,
                        signal: lifetime.signal,
                    });
                    if (error instanceof DomainError)
                        return reply
                            .code(error.status)
                            .send({ error: error.message });
                    if (error instanceof IdentifierError)
                        return reply.code(400).send({
                            error: "The property reference is invalid.",
                        });
                    if (error instanceof ProError)
                        return reply
                            .code(denied.has(error.code) ? 403 : 503)
                            .send({
                                error: denied.has(error.code)
                                    ? "An active Stash Pro subscription is required for automatic property values."
                                    : "Stash Pro could not be verified. Try again, or turn off automatic property values to save.",
                            });
                    return reply.code(503).send({
                        error: "The property could not be saved. Try again shortly.",
                    });
                } finally {
                    lifetime.cleanup();
                }
            },
        );
    };
