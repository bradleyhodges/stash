import { z } from "zod/v4";

import { ulidSchema } from "../records/identifiers";

const text = z.string().max(256).nullable();
export const identitySchema = z.object({
    entity: text,
    brand: text,
    domain: text,
    location: text,
    abn: text,
    phone: text,
    confidence: z.number().min(0).max(1).nullable(),
    source: z.enum(["openai", "brandfetch_transaction"]),
    model: text,
    evidence: z.array(z.string().max(2048)).max(20),
});
const id = { id: ulidSchema };
export const merchantCommandSchema = z.discriminatedUnion("action", [
    z.object({
        action: z.literal("match_rules"),
        limit: z.number().int().min(1).max(1000).default(200),
    }),
    z.object({ action: z.literal("prepare_backfill") }),
    z.object({ action: z.literal("cooldowns") }),
    z.object({
        action: z.literal("claim"),
        skip_logos: z.boolean().default(false),
        only_logos: z.boolean().default(false),
        only_named: z.boolean().default(false),
    }),
    z.object({
        action: z.literal("reserve"),
        ...id,
        provider: z.enum(["openai", "brandfetch_transaction"]),
        daily_cap: z
            .number()
            .int()
            .transform((v) => Math.max(1, Math.min(5000, v)))
            .default(500),
    }),
    z.object({
        action: z.literal("identified"),
        ...id,
        identity: identitySchema,
    }),
    z.object({ action: z.literal("research"), ...id }),
    z.object({ action: z.literal("fallback"), ...id }),
    z.object({
        action: z.literal("logo"),
        ...id,
        base64: z
            .string()
            .min(16)
            .max(349528)
            .regex(/^[A-Za-z0-9+/]+={0,2}$/),
        content_type: z.enum(["image/webp", "image/png", "image/jpeg"]),
        sha512: z.string().regex(/^[a-f0-9]{128}$/),
        domain: z.string().min(1).max(256),
        cache_seconds: z
            .number()
            .int()
            .min(1)
            .max(2_592_000)
            .default(2_592_000),
    }),
    z.object({
        action: z.enum(["negative", "complete", "retry", "defer"]),
        ...id,
        code: z.string().max(80).nullish(),
        logo_url: z.url().max(2048).nullable().optional(),
    }),
]);
export type MerchantCommand = z.infer<typeof merchantCommandSchema>;
export interface MerchantJob {
    stage: "identify" | "fallback" | "logo";
    attempts: number;
    research_attempt: number;
}
