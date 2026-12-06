import type { DurableJobStore } from "@repo/database/jobs";
import { JobAccessError } from "@repo/database/jobs/types";
import {
    type JobCommand,
    jobCommandSchema,
    jobHistorySchema,
} from "@repo/shared/jobs/schema";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";

import { reportCoreRequestFailure } from "../logging.js";

/** Keep request errors safe while retaining unexpected storage failures for administrators. */
const failure = (error: unknown, reply: FastifyReply) => {
    if (!(error instanceof JobAccessError) || error.status >= 500)
        reportCoreRequestFailure("jobs_request", error, reply.request, 503);

    return reply
        .code(error instanceof JobAccessError ? error.status : 503)
        .send({
            error:
                error instanceof JobAccessError
                    ? error.message
                    : "Jobs are temporarily unavailable",
            ...(error instanceof JobAccessError && error.code
                ? { code: error.code }
                : {}),
        });
};

/** Requests only persist commands. The internal runtime owns every runner invocation. */
export function jobRoutes(
    store: Pick<DurableJobStore, "read" | "command">,
    actor: (request: FastifyRequest) => string,
    validateCommand?: (command: JobCommand) => Promise<void>,
): FastifyPluginAsync {
    return async (app) => {
        app.get("/jobs", { handlerTimeout: 15_000 }, async (request, reply) => {
            try {
                const parsed = jobHistorySchema.safeParse(request.query);
                if (!parsed.success)
                    throw new JobAccessError("Check history filters");

                return await store.read(actor(request), parsed.data);
            } catch (error) {
                return failure(error, reply);
            }
        });
        app.post(
            "/jobs/commands",
            { bodyLimit: 16_384, handlerTimeout: 15_000 },
            async (request, reply) => {
                try {
                    const parsed = jobCommandSchema.safeParse(request.body);
                    if (!parsed.success)
                        throw new JobAccessError("Check the job command");
                    await validateCommand?.(parsed.data);
                    const result = await store.command(
                        actor(request),
                        parsed.data,
                    );

                    return reply
                        .code(parsed.data.action === "configure" ? 200 : 202)
                        .send(result);
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
    };
}
