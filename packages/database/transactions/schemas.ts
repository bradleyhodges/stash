import { z } from "zod";

const id = z.string().min(1).max(200);
const date = z.union([z.literal(""), z.iso.date()]);
export const transactionFilters = z
    .object({
        page: z.coerce.number().int().min(1).max(10000).default(1),
        limit: z.coerce
            .number()
            .pipe(
                z.union([
                    z.literal(10),
                    z.literal(25),
                    z.literal(50),
                    z.literal(100),
                ]),
            )
            .default(50),
        search: z.string().max(100).default(""),
        account: z.string().max(200).default(""),
        from: date.default(""),
        to: date.default(""),
    })
    .refine(
        (value) => !value.from || !value.to || value.from <= value.to,
        "The end date must follow the start date",
    );
export const transactionCommand = z.discriminatedUnion("action", [
    z
        .object({
            action: z.literal("annotate"),
            connectionId: id,
            accountId: id,
            transactionId: id,
            category: z.string().trim().min(1).max(100),
            note: z.string().trim().max(1000),
            isTransfer: z.boolean(),
        })
        .strict(),
    z
        .object({
            action: z.literal("rule.save"),
            rule: z
                .object({
                    id: z.uuid(),
                    name: z.string().trim().min(1).max(120),
                    pattern: z.string().trim().min(2).max(160),
                    category: z.string().trim().min(1).max(100),
                    direction: z.enum(["any", "income", "expense"]),
                    isTransfer: z.boolean(),
                    enabled: z.boolean(),
                })
                .strict(),
        })
        .strict(),
    z.object({ action: z.literal("rule.delete"), id: z.uuid() }).strict(),
    z
        .object({
            action: z.enum(["recurring.accept", "recurring.dismiss"]),
            key: z.string().regex(/^[a-f0-9]{64}$/),
        })
        .strict(),
]);
