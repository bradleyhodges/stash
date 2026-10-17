import { z } from "zod";
import { ulidSchema } from "../records/identifiers";
import { selectionFields, transactionDate, validFilterRange } from "./filters";
import { ruleConditionsSchema } from "./rule-conditions";

const id = z.string().min(1).max(200);
const category = z
    .string()
    .min(1)
    .max(100)
    .refine((value) => value.trim().length > 0);
const date = z.union([z.literal(""), transactionDate]);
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
        ...selectionFields,
        from: date.default(""),
        to: date.default(""),
    })
    .refine(validFilterRange, "The end date must follow the start date");
export const transactionCommand = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("annotate"),
        connectionId: id,
        accountId: id,
        transactionId: id,
        category,
        note: z.string().trim().max(1000),
        isTransfer: z.boolean(),
        budgetItemId: ulidSchema.nullable().optional(),
    }),
    z
        .object({
            action: z.literal("rule.save"),
            rule: z
                .object({
                    id: ulidSchema,
                    name: z.string().trim().min(1).max(120),
                    pattern: z.string().trim().min(2).max(160),
                    conditions: ruleConditionsSchema.nullish(),
                    category,
                    direction: z.enum(["any", "income", "expense"]),
                    isTransfer: z.boolean(),
                    enabled: z.boolean(),
                })
                .strict()
                .transform((rule) => {
                    const conditions = rule.conditions ?? [[rule.pattern]];
                    return { ...rule, conditions, pattern: conditions[0][0] };
                }),
        })
        .strict(),
    z.object({ action: z.literal("rule.delete"), id: ulidSchema }).strict(),
    z
        .object({
            action: z.enum(["recurring.accept", "recurring.dismiss"]),
            key: z.string().regex(/^[a-f0-9]{64}$/),
        })
        .strict(),
]);
