import { z } from "zod";

// Version 1 of workers/pro-services/README.md. This public client deliberately
// has no build/runtime dependency on the separately deployed private repository.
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
const date = z.iso.date();
const decimal = z
    .string()
    .max(100)
    .regex(/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/)
    .refine((value) => /[1-9]/.test(value));
const rate = decimal.nullable();
export const marketQuerySchema = z.discriminatedUnion("kind", [
    z
        .strictObject({ kind: z.literal("fx"), from: date, to: date })
        .refine(
            (value) =>
                value.from >= "2000-01-01" &&
                value.to >= value.from &&
                Date.parse(value.to) - Date.parse(value.from) <=
                    365 * 86400_000,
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
        from: date,
        to: date,
        rows: z
            .array(
                z.strictObject({
                    date,
                    asOf: z.iso.datetime({ offset: true }),
                    rates: z.strictObject({
                        AUD: rate,
                        NZD: rate,
                        CAD: rate,
                        GBP: rate,
                        EUR: rate,
                        DKK: rate,
                        NOK: rate,
                        PLN: rate,
                        SEK: rate,
                        BRL: rate,
                    }),
                }),
            )
            .max(366),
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
        price: decimal,
        asOf: z.iso.datetime({ offset: true }),
    }),
    z.strictObject({
        apiVersion: z.literal("1"),
        kind: z.literal("metal"),
        symbol: z.enum(["XAU", "XAG", "XPT", "XPD"]),
        currency: z.literal("USD"),
        unit: z.literal("troy_ounce"),
        price: decimal,
        asOf: z.iso.datetime({ offset: true }),
    }),
]);
export type QuoteResponse = z.infer<typeof quoteSchema>;
export const marketSchema = z.union([fxSchema, quoteSchema]);
export type MarketResponse = z.infer<typeof marketSchema>;
