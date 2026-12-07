import { z } from "zod/v4";
import { ulidSchema } from "../records/identifiers";
import {
    budgetItemsSaveSchema,
    budgetPreferencesSaveSchema,
    budgetSourceKeySchema,
} from "./editor-schemas";
import { budgetMoneySchema } from "./fields";

const linkedAccountIdSchema = z.string().min(1).max(128).nullable();

export const budgetPlanCommandSchema = z.discriminatedUnion("action", [
    budgetItemsSaveSchema,
    budgetPreferencesSaveSchema,
    z.strictObject({
        action: z.literal("calendar.save"),
        requestId: z.uuid(),
        preferences: z.strictObject({
            sourceKey: budgetSourceKeySchema,
            showInBillsCalendar: z.boolean(),
            notifyUpcomingPayments: z.boolean(),
        }),
    }),
    z.strictObject({
        action: z.literal("assignment.save"),
        requestId: z.uuid(),
        assignment: z.strictObject({
            sourceKey: budgetSourceKeySchema,
            category: z
                .string()
                .min(1)
                .max(100)
                .refine((value) => value.trim().length > 0),
            merchant: z.string().trim().max(160),
            accountId: linkedAccountIdSchema,
            fundingSourceKey: budgetSourceKeySchema.nullable(),
        }),
    }),
    z.strictObject({
        action: z.literal("allocation.save"),
        requestId: z.uuid(),
        allocation: z
            .strictObject({
                id: ulidSchema,
                name: z.string().trim().min(1).max(160),
                preset: z.enum([
                    "cash_savings",
                    "emergency_fund",
                    "holiday",
                    "investments",
                    "custom",
                ]),
                mode: z.enum(["fixed", "percent", "remainder"]),
                amount: budgetMoneySchema,
                currency: z
                    .string()
                    .regex(/^[A-Z]{3}$/)
                    .optional(),
                accountId: linkedAccountIdSchema,
                goalId: z.string().min(1).max(128).nullable(),
                enabled: z.boolean(),
            })
            .superRefine((allocation, ctx) => {
                // Percent allocations have a separate upper bound from fixed amounts
                if (allocation.mode === "percent" && allocation.amount > 100)
                    ctx.addIssue({
                        code: "custom",
                        path: ["amount"],
                        message: "Use a percentage between 0 and 100",
                    });

                // Remainder allocations calculate their own amount from remaining income
                if (allocation.mode === "remainder" && allocation.amount !== 0)
                    ctx.addIssue({
                        code: "custom",
                        path: ["amount"],
                        message: "Remaining income is calculated automatically",
                    });
            }),
    }),
    z.strictObject({
        action: z.literal("allocation.archive"),
        requestId: z.uuid(),
        id: ulidSchema,
    }),
]);

export type BudgetPlanCommand = z.infer<typeof budgetPlanCommandSchema>;
