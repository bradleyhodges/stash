import { z } from "zod/v4";
import { ulidSchema } from "../records/identifiers";

/** Normalizes internal whitespace before applying the stored payee name length limit. */
export const payeeNameSchema = z
    .string()
    .max(1000)
    .transform((value) => value.replace(/\s+/gu, " ").trim())
    .pipe(
        z
            .string()
            .min(1, "Enter a payee name")
            .max(160, "Keep the payee name to 160 characters"),
    );

export const payeeListSchema = z.object({
    search: z.string().trim().max(160).default(""),
    status: z.enum(["active", "archived", "unused", "all"]).default("active"),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type PayeeListInput = z.infer<typeof payeeListSchema>;

export const payeeCommandSchema = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("create"), name: payeeNameSchema }),
    z.strictObject({
        action: z.literal("rename"),
        id: ulidSchema,
        name: payeeNameSchema,
    }),
    z.strictObject({ action: z.literal("archive"), id: ulidSchema }),
    z.strictObject({ action: z.literal("restore"), id: ulidSchema }),
    z.strictObject({ action: z.literal("delete"), id: ulidSchema }),
    z.strictObject({
        action: z.literal("merge"),
        id: ulidSchema,
        targetId: ulidSchema,
        // The merge can check if the previewed number of linked items is still current
        expectedItemCount: z.number().int().nonnegative().max(1_000_000),
    }),
]);

export type PayeeCommand = z.infer<typeof payeeCommandSchema>;
