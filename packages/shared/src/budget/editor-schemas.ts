import { z } from "zod/v4";
import { billMatchingRuleSchema } from "../budget-matching/schemas";
import {
    MAX_BUDGET_CATEGORY_ORDER,
    MAX_BUDGET_ITEM_ORDER,
} from "../transactions/category-limits";
import { BUDGET_COLUMNS } from "./editor-types";
import { budgetMoneySchema } from "./fields";
import { recurrenceExceptionsSchema } from "./recurrence-schemas";

export const budgetSourceKeySchema = z
    .string()
    .max(160)
    .regex(/^(employment|rental|liability|budget):[a-zA-Z0-9_-]+$/);

export const budgetPrioritySchema = z.enum([
    "essential",
    "important",
    "flexible",
    "optional",
]);

const hasUniqueValues = <T>(values: T[]): boolean =>
    new Set(values).size === values.length;

const visibleColumnsSchema = z
    .array(z.enum(BUDGET_COLUMNS))
    .max(BUDGET_COLUMNS.length)
    .refine(hasUniqueValues);

/** Validates edits to an assignment and, for a manual budget, its scheduled payment. */
export const budgetEditorItemSchema = z
    .strictObject({
        sourceKey: budgetSourceKeySchema,
        category: z
            .string()
            .min(1)
            .max(100)
            .refine((value) => value.trim().length > 0),
        merchant: z.string().trim().max(160),
        payeeId: z.string().min(1).max(128).nullable().optional(),
        description: z.string().trim().max(2000).optional(),
        tags: z
            .array(z.string().trim().min(1).max(40))
            .max(20)
            .transform((values) => [...new Set(values)])
            .optional(),
        accountId: z.string().min(1).max(128).nullable(),
        fundingSourceKey: budgetSourceKeySchema.nullable(),
        priority: budgetPrioritySchema,
        extraMonthlyPayment: budgetMoneySchema.optional(),
        showInBillsCalendar: z.boolean().optional(),
        notifyUpcomingPayments: z.boolean().optional(),
        budget: z
            .strictObject({
                id: z.string().min(1).max(128),
                name: z.string().trim().min(1).max(160),
                direction: z.enum(["income", "expense"]),
                amount: budgetMoneySchema,
                currency: z.string().regex(/^[A-Z]{3}$/),
                frequency: z.enum([
                    "week",
                    "fortnight",
                    "month",
                    "two-months",
                    "quarter",
                    "year",
                ]),
                nextDue: z.iso.date(),
                ...recurrenceExceptionsSchema,
            })
            .optional(),
    })
    .superRefine((item, ctx) => {
        // A top-up applies only when the underlying source is a liability
        if (
            item.extraMonthlyPayment &&
            !item.sourceKey.startsWith("liability:")
        )
            ctx.addIssue({
                code: "custom",
                path: ["extraMonthlyPayment"],
                message: "Extra payments are only available for liabilities",
            });

        // Schedule details can update the manual budget represented by this item
        if (item.budget && item.sourceKey !== `budget:${item.budget.id}`)
            ctx.addIssue({
                code: "custom",
                path: ["budget"],
                message: "Only the matching manual budget can be edited",
            });
    });

/** Validates the full editor draft, including the expected revision supplied for the write. */
export const budgetItemsSaveSchema = z
    .strictObject({
        action: z.literal("items.save"),
        requestId: z.uuid(),
        expectedRevision: z.string().max(64),
        visibleColumns: visibleColumnsSchema.optional(),
        deletedBudgetIds: z
            .array(
                z
                    .string()
                    .min(1)
                    .max(128)
                    .regex(/^[a-zA-Z0-9_-]+$/),
            )
            .max(500)
            .refine(hasUniqueValues, "Each deleted budget must appear once")
            .optional(),
        items: z
            .array(budgetEditorItemSchema)
            .max(500)
            .refine(
                (items) => hasUniqueValues(items.map((item) => item.sourceKey)),
                "Each item must appear once",
            ),
        matchingRules: z
            .array(billMatchingRuleSchema)
            .max(200)
            .refine(
                (rules) =>
                    hasUniqueValues(rules.map((rule) => rule.id)) &&
                    hasUniqueValues(rules.map((rule) => rule.sourceKey)),
                "Each rule and bill must appear once",
            )
            .optional(),
        categoryOrder: z
            .array(
                z
                    .string()
                    .min(1)
                    .max(100)
                    .refine((value) => value.trim().length > 0),
            )
            .max(MAX_BUDGET_CATEGORY_ORDER)
            .refine(hasUniqueValues, "Each category must appear once"),
        itemOrder: z
            .array(budgetSourceKeySchema)
            .max(MAX_BUDGET_ITEM_ORDER)
            .refine(hasUniqueValues, "Each item must appear once"),
    })
    .superRefine((command, ctx) => {
        // A deleted budget must disappear from the draft and from surviving references
        const deleted = new Set(
            command.deletedBudgetIds?.map((id) => `budget:${id}`),
        );
        if (
            command.itemOrder.some((key) => deleted.has(key)) ||
            command.items.some(
                (item) =>
                    deleted.has(item.sourceKey) ||
                    (item.fundingSourceKey &&
                        deleted.has(item.fundingSourceKey)),
            ) ||
            command.matchingRules?.some((rule) => deleted.has(rule.sourceKey))
        )
            ctx.addIssue({
                code: "custom",
                message:
                    "Remove deleted budgets and their references from the draft",
            });

        // The saved order must account for every edited category and item
        const orderedItems = new Set(command.itemOrder);
        const orderedCategories = new Set(command.categoryOrder);
        if (
            command.items.some(
                (item) =>
                    !orderedItems.has(item.sourceKey) ||
                    !orderedCategories.has(item.category),
            )
        )
            ctx.addIssue({
                code: "custom",
                message:
                    "Include every edited item and category in the saved order",
            });
    });

export const budgetPreferencesSaveSchema = z
    .strictObject({
        action: z.literal("preferences.save"),
        requestId: z.uuid(),
        visibleColumns: visibleColumnsSchema.optional(),
        showCategoryTotals: z.boolean().optional(),
        showCents: z.boolean().optional(),
        paydaySource: z
            .string()
            .max(160)
            .regex(
                /^(all:(fortnight|month)|(employment|rental|budget):[a-zA-Z0-9_-]+)$/,
            )
            .optional(),
    })
    .refine(
        (command) =>
            command.visibleColumns !== undefined ||
            command.showCategoryTotals !== undefined ||
            command.showCents !== undefined ||
            command.paydaySource !== undefined,
        "Choose a preference to update",
    );
