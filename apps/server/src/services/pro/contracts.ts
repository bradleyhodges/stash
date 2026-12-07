import { z } from "zod";

const EARLIEST_FX_DATE = "2000-01-01";
const MAX_FX_RANGE_MS = 365 * 86_400_000;
const MAX_FX_ROWS = 366;

const DATE_SCHEMA = z.iso.date();

// Keep decimal values as strings so the service never rounds provider data
const DECIMAL_SCHEMA = z
    .string()
    .max(100)
    .regex(/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/)
    .refine((value) => /[1-9]/.test(value));

const RATE_SCHEMA = DECIMAL_SCHEMA.nullable();

// These schemas mirror version 1 of workers/pro-services/README.md without a runtime dependency on that repository
export const hexSecret = z.string().regex(/^[a-f0-9]{64}$/);

export const productKeySchema = z
    .string()
    .trim()
    .regex(/^(?:[a-zA-Z0-9]{25}|[a-zA-Z0-9]{5}(?:-[a-zA-Z0-9]{5}){4})$/)
    .transform((value) =>
        value
            .replaceAll("-", "")
            .toUpperCase()
            .replace(/(.{5})(?=.)/g, "$1-"),
    );

export const metadataSchema = z.strictObject({
    isDocker: z.boolean(),
    os: z.string().trim().min(1).max(80),
    osVersion: z.string().trim().min(1).max(120),
    sourceVersion: z.string().trim().min(1).max(80),
    sourceCommit: z.string().trim().min(1).max(80),
    postgresVersion: z.string().trim().min(1).max(80),
});

export type ProMetadata = z.infer<typeof metadataSchema>;

export const authSchema = z.strictObject({
    credential: hexSecret,
    fingerprint: hexSecret,
    fingerprintVersion: z.literal(1),
});

export type InstanceAuth = z.infer<typeof authSchema>;

export const activationSchema = authSchema
    .extend({
        productKey: productKeySchema,
        activationProof: hexSecret,
        metadata: metadataSchema,
    })
    .refine((value) => value.credential !== value.activationProof);

export type ActivationRequest = z.infer<typeof activationSchema>;

export const entitlementSchema = z.strictObject({
    apiVersion: z.literal("1"),
    instanceId: z.string().regex(/^instance_[A-Za-z0-9]{10,64}$/),
    entitlement: z.strictObject({
        status: z.literal("active"),
        subscriptionStatus: z.enum(["active", "trialing"]),
        features: z.tuple([
            z.literal("market_data"),
            z.literal("remote_backups"),
            z.literal("uptime_monitoring"),
        ]),
        checkedAt: z.iso.datetime({ offset: true }),
    }),
});

export type EntitlementResponse = z.infer<typeof entitlementSchema>;

export const heartbeatRequestSchema = z.strictObject({
    apiVersion: z.literal("1"),
    healthy: z.boolean(),
});

export const heartbeatResponseSchema = z.strictObject({
    apiVersion: z.literal("1"),
    receivedAt: z.iso.datetime({ offset: true }),
});

export const marketQuerySchema = z.discriminatedUnion("kind", [
    z
        .strictObject({
            kind: z.literal("fx"),
            from: DATE_SCHEMA,
            to: DATE_SCHEMA,
        })
        .refine(
            (value) =>
                value.from >= EARLIEST_FX_DATE &&
                value.to >= value.from &&
                Date.parse(value.to) - Date.parse(value.from) <=
                    MAX_FX_RANGE_MS,
        ),
    z.strictObject({
        kind: z.literal("crypto"),
        symbol: z.enum(["BTC", "ETH"]),
    }),
    z.strictObject({
        kind: z.literal("metal"),
        symbol: z.enum(["XAU", "XAG", "XPT", "XPD"]),
    }),
]);

export type MarketQuery = z.infer<typeof marketQuerySchema>;

export const fxSchema = z
    .strictObject({
        apiVersion: z.literal("1"),
        kind: z.literal("fx"),
        base: z.literal("USD"),
        from: DATE_SCHEMA,
        to: DATE_SCHEMA,
        rows: z
            .array(
                z.strictObject({
                    date: DATE_SCHEMA,
                    asOf: z.iso.datetime({ offset: true }),
                    rates: z.strictObject({
                        AUD: RATE_SCHEMA,
                        NZD: RATE_SCHEMA,
                        CAD: RATE_SCHEMA,
                        GBP: RATE_SCHEMA,
                        EUR: RATE_SCHEMA,
                        DKK: RATE_SCHEMA,
                        NOK: RATE_SCHEMA,
                        PLN: RATE_SCHEMA,
                        SEK: RATE_SCHEMA,
                        BRL: RATE_SCHEMA,
                    }),
                }),
            )
            .max(MAX_FX_ROWS),
    })
    .refine((value) =>
        value.rows.every(
            (row, index) =>
                row.date >= value.from &&
                row.date <= value.to &&
                row.date > (value.rows[index - 1]?.date ?? ""),
        ),
    );

export type FxResponse = z.infer<typeof fxSchema>;

export const quoteSchema = z.discriminatedUnion("kind", [
    z.strictObject({
        apiVersion: z.literal("1"),
        kind: z.literal("crypto"),
        symbol: z.enum(["BTC", "ETH"]),
        currency: z.literal("USD"),
        unit: z.literal("coin"),
        price: DECIMAL_SCHEMA,
        asOf: z.iso.datetime({ offset: true }),
    }),
    z.strictObject({
        apiVersion: z.literal("1"),
        kind: z.literal("metal"),
        symbol: z.enum(["XAU", "XAG", "XPT", "XPD"]),
        currency: z.literal("USD"),
        unit: z.literal("troy_ounce"),
        price: DECIMAL_SCHEMA,
        asOf: z.iso.datetime({ offset: true }),
    }),
]);

export type QuoteResponse = z.infer<typeof quoteSchema>;

export const marketSchema = z.union([fxSchema, quoteSchema]);

export type MarketResponse = z.infer<typeof marketSchema>;
