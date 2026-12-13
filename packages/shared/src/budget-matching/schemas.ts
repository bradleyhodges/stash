import { z } from "zod/v4";
import { budgetMoneySchema } from "../budget/fields";
import { ulidSchema } from "../records/identifiers";
import { billTransactionKey, MAX_BILL_MATCHING_PAYMENTS } from "./types";

export const transactionIdentitySchema = z.strictObject({
    connectionId: z.string().min(1).max(200),
    accountId: z.string().min(1).max(200),
    transactionId: z.string().min(1).max(200),
});

const transactionIdentitiesSchema = z
    .array(transactionIdentitySchema)
    .max(MAX_BILL_MATCHING_PAYMENTS)
    .refine(
        (transactions) =>
            new Set(transactions.map(billTransactionKey)).size ===
            transactions.length,
        "Select each transaction once",
    );

const accountIdsSchema = z
    .array(ulidSchema)
    .min(1, "Select at least one account")
    .max(100)
    .refine(
        (ids) => new Set(ids).size === ids.length,
        "Select each account once",
    );

/** Defines bill matching criteria and the prior transactions used to infer frequency. */
export const billMatchingRuleSchema = z
    .strictObject({
        id: ulidSchema,
        sourceKey: z
            .string()
            .max(160)
            .regex(/^(budget|liability):[a-zA-Z0-9_-]+$/),
        name: z.string().trim().min(1).max(160),
        enabled: z.boolean(),
        currency: z.string().regex(/^[A-Z]{3}$/),
        merchantId: z.string().min(1).max(200).nullable(),
        merchantName: z.string().trim().min(1).max(200).nullable(),
        merchantNames: z
            .array(z.string().trim().min(1).max(200))
            .max(20)
            .optional(),
        amount: budgetMoneySchema.nullable(),
        amountTolerance: budgetMoneySchema,
        intervalDays: z.number().int().min(1).max(730).nullable(),
        intervalToleranceDays: z.number().int().min(0).max(60),
        descriptionKeywords: z.array(z.string().trim().min(2).max(100)).max(12),
        transfersOnly: z.boolean().optional(),
        fromAccountIds: accountIdsSchema.optional(),
        toAccountIds: accountIdsSchema.optional(),
        seedTransactions: transactionIdentitiesSchema,
    })
    .superRefine((rule, ctx) => {
        // Require a condition that can identify a charge even when there is no schedule
        if (
            !rule.merchantId &&
            !rule.merchantName &&
            !rule.merchantNames?.length &&
            rule.amount === null &&
            !rule.descriptionKeywords.length &&
            !rule.transfersOnly &&
            !rule.fromAccountIds?.length &&
            !rule.toAccountIds?.length
        )
            ctx.addIssue({
                code: "custom",
                message:
                    "Add a merchant, amount, description, transfer or account condition",
            });

        // Treat amount tolerance as a range around a known positive amount
        if (
            rule.amount !== null &&
            (rule.amount <= 0 || rule.amountTolerance >= rule.amount)
        )
            ctx.addIssue({
                code: "custom",
                path: ["amountTolerance"],
                message: "The amount range must remain above zero",
            });
        if (rule.amount === null && rule.amountTolerance !== 0)
            ctx.addIssue({
                code: "custom",
                path: ["amountTolerance"],
                message: "Enable an amount before setting its tolerance",
            });

        // A frequency range requires a known charge and a tolerance shorter than the interval
        if (
            rule.intervalDays !== null &&
            (rule.intervalToleranceDays >= rule.intervalDays ||
                !rule.seedTransactions.length)
        )
            ctx.addIssue({
                code: "custom",
                path: ["intervalDays"],
                message:
                    "Select a prior charge and use a tolerance shorter than the interval",
            });
        if (rule.intervalDays === null && rule.intervalToleranceDays !== 0)
            ctx.addIssue({
                code: "custom",
                path: ["intervalToleranceDays"],
                message: "Enable frequency before setting its tolerance",
            });
    });

export const billMatchingCommandSchema = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("rule.save"),
        requestId: z.uuid(),
        rule: billMatchingRuleSchema,
    }),
    z.strictObject({
        action: z.literal("rule.delete"),
        requestId: z.uuid(),
        id: ulidSchema,
    }),
    z.strictObject({
        action: z.literal("payments.read"),
        transactionIds: transactionIdentitiesSchema.min(1),
    }),
    z.strictObject({
        action: z.literal("suggest"),
        transactionIds: transactionIdentitiesSchema.refine(
            (transactions) => transactions.length > 0,
            "Select at least one transaction",
        ),
    }),
]);

export type BillMatchingCommand = z.infer<typeof billMatchingCommandSchema>;
