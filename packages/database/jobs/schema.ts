import { z } from "zod";

const jobId = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const runId = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
export const jobCommandSchema = z.discriminatedUnion("action", [
    z
        .object({
            action: z.literal("configure"),
            jobId,
            version: z.number().int().positive(),
            enabled: z.boolean(),
            schedule: z.string().min(9).max(100),
            timezone: z.string().min(1).max(64),
        })
        .strict(),
    z.object({ action: z.literal("run"), jobId, requestId: z.uuid() }).strict(),
    z
        .object({ action: z.literal("cancel"), runId, requestId: z.uuid() })
        .strict(),
]);
export type JobCommand = z.infer<typeof jobCommandSchema>;
export const jobHistorySchema = z
    .object({
        limit: z.coerce.number().int().min(1).max(100).default(25),
        cursor: runId.optional(),
        jobId: jobId.optional(),
    })
    .strict();
