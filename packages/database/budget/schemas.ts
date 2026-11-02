import { z } from "zod/v4";

import { ulidSchema } from "../records/identifiers";
import {
    budgetItemsSaveSchema,
    budgetPreferencesSaveSchema,
} from "./editor-schemas";

const sourceKey = z
    .string()
    .max(160)
    .regex(/^(employment|rental|liability|budget):[a-zA-Z0-9_-]+$/);
const accountId = z.string().min(1).max(128).nullable();
const money = z
    .number()
    .finite()
    .min(0)
    .max(1_000_000_000)
    .refine(
        (v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.0001,
        "Use at most two decimal places",
    );
export const budgetPlanCommandSchema = z.discriminatedUnion("action", [
    budgetItemsSaveSchema,
    budgetPreferencesSaveSchema,
    z.strictObject({
        action: z.literal("calendar.save"),
        requestId: z.uuid(),
        preferences: z.strictObject({
            sourceKey,
            showInBillsCalendar: z.boolean(),
            notifyUpcomingPayments: z.boolean(),
        }),
    }),
    z.strictObject({
        action: z.literal("assignment.save"),
        requestId: z.uuid(),
        assignment: z.strictObject({
            sourceKey,
            category: z
                .string()
                .min(1)
                .max(100)
                .refine((value) => value.trim().length > 0),
            merchant: z.string().trim().max(160),
            accountId,
            fundingSourceKey: sourceKey.nullable(),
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
                amount: money,
                currency: z
                    .string()
                    .regex(/^[A-Z]{3}$/)
                    .optional(),
                accountId,
                goalId: z.string().min(1).max(128).nullable(),
                enabled: z.boolean(),
            })
            .superRefine((a, ctx) => {
                if (a.mode === "percent" && a.amount > 100)
                    ctx.addIssue({
                        code: "custom",
                        path: ["amount"],
                        message: "Use a percentage between 0 and 100",
                    });
                if (a.mode === "remainder" && a.amount !== 0)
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
