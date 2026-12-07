import { ulidSchema } from "@repo/shared/records/identifiers";
import { z } from "zod";
import { selectionFields, transactionDate, validFilterRange } from "./filters";
import { ruleConditionsSchema } from "./rule-conditions";

const transactionId = z.string().min(1).max(200);

const categoryName = z
    .string()
    .min(1)
    .max(100)
    .refine((value) => value.trim().length > 0);

const optionalDate = z.union([z.literal(""), transactionDate]);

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
        from: optionalDate.default(""),
        to: optionalDate.default(""),
    })
    .refine(validFilterRange, "The end date must follow the start date");

export const transactionCommand = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("annotate"),
        connectionId: transactionId,
        accountId: transactionId,
        transactionId,
        category: categoryName,
        note: z.string().trim().max(1000),
        isTransfer: z.boolean(),
        budgetItemId: ulidSchema.nullable().optional(),
    }),
    z.strictObject({
        action: z.literal("rule.save"),
        rule: z
            .strictObject({
                id: ulidSchema,
                name: z.string().trim().min(1).max(120),
                pattern: z.string().trim().min(2).max(160),
                conditions: ruleConditionsSchema.nullish(),
                category: categoryName,
                direction: z.enum(["any", "income", "expense"]),
                isTransfer: z.boolean(),
                enabled: z.boolean(),
            })
            .transform((rule) => {
                // Keep the first phrase in the legacy pattern field for older readers
                const conditions = rule.conditions ?? [[rule.pattern]];

                return { ...rule, conditions, pattern: conditions[0][0] };
            }),
    }),
    z.strictObject({ action: z.literal("rule.delete"), id: ulidSchema }),
    z.strictObject({
        action: z.enum(["recurring.accept", "recurring.dismiss"]),
        key: z.string().regex(/^[a-f0-9]{64}(?:[a-f0-9]{64})?$/),
    }),
]);
