import { z } from "zod/v4";
import { ulidSchema } from "../records/identifiers";

const DAILY_RESERVATION_LIMIT = 5_000;
const MAX_ENCODED_LOGO_LENGTH = 349_528;
const MAX_CACHE_SECONDS = 2_592_000;

const merchantTextSchema = z.string().max(256).nullable();

const merchantIdFields = { id: ulidSchema };

export const identitySchema = z.object({
    entity: merchantTextSchema,
    brand: merchantTextSchema,
    domain: merchantTextSchema,
    location: merchantTextSchema,
    abn: merchantTextSchema,
    phone: merchantTextSchema,
    confidence: z.number().min(0).max(1).nullable(),
    source: z.enum(["openai", "brandfetch_transaction"]),
    model: merchantTextSchema,
    evidence: z.array(z.string().max(2048)).max(20),
});

/** Covers the identification and logo worker's queue, reservation and completion commands. */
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
        ...merchantIdFields,
        provider: z.enum(["openai", "brandfetch_transaction"]),
        daily_cap: z
            .number()
            .int()
            .transform((cap) =>
                Math.max(1, Math.min(DAILY_RESERVATION_LIMIT, cap)),
            )
            .default(500),
    }),
    z.object({
        action: z.literal("identified"),
        ...merchantIdFields,
        identity: identitySchema,
    }),
    z.object({ action: z.literal("research"), ...merchantIdFields }),
    z.object({ action: z.literal("fallback"), ...merchantIdFields }),
    z.object({
        action: z.literal("logo"),
        ...merchantIdFields,
        base64: z
            .string()
            .min(16)
            .max(MAX_ENCODED_LOGO_LENGTH)
            .regex(/^[A-Za-z0-9+/]+={0,2}$/),
        content_type: z.enum(["image/webp", "image/png", "image/jpeg"]),
        sha512: z.string().regex(/^[a-f0-9]{128}$/),
        domain: z.string().min(1).max(256),
        cache_seconds: z
            .number()
            .int()
            .min(1)
            .max(MAX_CACHE_SECONDS)
            .default(MAX_CACHE_SECONDS),
    }),
    z.object({
        action: z.enum(["negative", "complete", "retry", "defer"]),
        ...merchantIdFields,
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
