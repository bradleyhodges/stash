import type { DurableJobStore } from "@repo/database/jobs";
import { JobAccessError } from "@repo/database/jobs/types";
import {
    type JobCommand,
    jobCommandSchema,
    jobHistorySchema,
} from "@repo/shared/jobs/schema";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { reportCoreRequestFailure } from "../logging.js";

const JOB_HANDLER_TIMEOUT_MS = 15_000;
const JOB_COMMAND_MAX_BYTES = 16_384;

/**
 * Register job history and durable command endpoints.
 *
 * @param store - The durable history and command store.
 * @param actor - Resolves the authenticated actor for this request.
 * @param validateCommand - Optional domain validation before persistence.
 *
 * @returns A Fastify plugin that persists commands for the scheduler to execute.
 */
export const jobRoutes = (
    store: Pick<DurableJobStore, "read" | "command">,
    actor: (request: FastifyRequest) => string,
    validateCommand?: (command: JobCommand) => Promise<void>,
): FastifyPluginAsync => {
    return async (app) => {
        app.get(
            "/jobs",
            { handlerTimeout: JOB_HANDLER_TIMEOUT_MS },
            async (request, reply) => {
                try {
                    const parsed = jobHistorySchema.safeParse(request.query);
                    if (!parsed.success)
                        throw new JobAccessError("Check history filters");

                    return await store.read(actor(request), parsed.data);
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
        app.post(
            "/jobs/commands",
            {
                bodyLimit: JOB_COMMAND_MAX_BYTES,
                handlerTimeout: JOB_HANDLER_TIMEOUT_MS,
            },
            async (request, reply) => {
                try {
                    const parsed = jobCommandSchema.safeParse(request.body);
                    if (!parsed.success)
                        throw new JobAccessError("Check the job command");

                    // Validate the domain precondition before storing a command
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
};

/**
 * Return a safe job-route failure and log unexpected causes for administrators.
 *
 * @param error - The domain or storage failure.
 * @param reply - The current Fastify response.
 *
 * @returns The response with an explicit status and public error body.
 */
const failure = (error: unknown, reply: FastifyReply): FastifyReply => {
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
