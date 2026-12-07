import { z } from "zod";

const jobIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);

const jobRunIdSchema = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);

/** Configuration changes use a job version, while start and cancel commands carry a request ID. */
export const jobCommandSchema = z.discriminatedUnion("action", [
    z
        .object({
            action: z.literal("configure"),
            jobId: jobIdSchema,
            version: z.number().int().positive(),
            enabled: z.boolean(),
            schedule: z.string().min(9).max(100),
            timezone: z.string().min(1).max(64),
        })
        .strict(),
    z
        .object({
            action: z.literal("run"),
            jobId: jobIdSchema,
            requestId: z.uuid(),
        })
        .strict(),
    z
        .object({
            action: z.literal("cancel"),
            runId: jobRunIdSchema,
            requestId: z.uuid(),
        })
        .strict(),
]);

export type JobCommand = z.infer<typeof jobCommandSchema>;

export const jobHistorySchema = z
    .object({
        limit: z.coerce.number().int().min(1).max(100).default(25),
        cursor: jobRunIdSchema.optional(),
        jobId: jobIdSchema.optional(),
    })
    .strict();
