import type { AllocationPlan } from "@repo/database/budget/allocation-types";
import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import {
    type BudgetEditorItem,
    DEFAULT_BUDGET_PRIORITY,
} from "@repo/database/budget/editor-types";
import { ANNUAL_PAYMENTS } from "@repo/database/budget/schedule";
import type { BillMatchingRule } from "@repo/database/budget-matching/types";
import type { Budget } from "@repo/database/wealth/types";

export const BUDGET_CATEGORIES = [
    "Home & utilities",
    "Property & mortgage",
    "Groceries",
    "Transport",
    "Insurance",
    "Health & personal",
    "Dining & entertainment",
    "Pets",
    "Shopping",
    "Subscriptions",
    "Business",
    "Loan repayments",
    "Salary",
    "Rental income",
    "Other income",
    "Uncategorised",
];

export interface BudgetDraft {
    base: AllocationPlan;
    items: BudgetEditorItem[];
    categoryOrder: string[];
    itemOrder: string[];
    original: string;
    matchingRules: BillMatchingRule[];
    deletedBudgetIds: string[];
}

/** Read-only navigation metadata must not enter strict budget mutation payloads. */
export function editableBudget({
    id,
    name,
    direction,
    amount,
    currency,
    frequency,
    nextDue,
}: Budget) {
    return { id, name, direction, amount, currency, frequency, nextDue };
}

function fingerprint(
    draft: Pick<
        BudgetDraft,
        | "items"
        | "categoryOrder"
        | "itemOrder"
        | "matchingRules"
        | "deletedBudgetIds"
    >,
) {
    return JSON.stringify([
        draft.items,
        draft.categoryOrder,
        draft.itemOrder,
        draft.matchingRules,
        draft.deletedBudgetIds,
    ]);
}

/** Freeze the server snapshot so background refreshes cannot overwrite unsaved edits. */
export function createBudgetDraft(plan: AllocationPlan): BudgetDraft {
    const items = plan.entries.map(
        (entry): BudgetEditorItem => ({
            sourceKey: entry.id,
            category: entry.category,
            merchant: entry.merchant,
            accountId:
                entry.source === "employment" || entry.source === "rental"
                    ? null
                    : entry.accountId,
            fundingSourceKey: entry.fundingSourceKey,
            priority: entry.priority ?? DEFAULT_BUDGET_PRIORITY,
            ...(entry.budget ? { budget: editableBudget(entry.budget) } : {}),
        }),
    );
    const keys = new Set(items.map((item) => item.sourceKey));
    const draft = {
        base: plan,
        items,
        categoryOrder: [
            ...new Set([
                ...(plan.editor?.categoryOrder ?? []),
                ...BUDGET_CATEGORIES,
                ...items.map((item) => item.category),
            ]),
        ],
        itemOrder: [
            ...new Set([
                ...(plan.editor?.itemOrder ?? []).filter((key) =>
                    keys.has(key),
                ),
                ...keys,
            ]),
        ],
        original: "",
        matchingRules: [] as BillMatchingRule[],
        deletedBudgetIds: [] as string[],
    };
    // Global order is canonical by category; dragging without a visible move must stay clean.
    draft.itemOrder = draft.categoryOrder.flatMap((category) =>
        draft.itemOrder.filter(
            (key) =>
                items.find((item) => item.sourceKey === key)?.category ===
                category,
        ),
    );
    draft.original = fingerprint(draft);
    return draft;
}

export const draftChanged = (draft: BudgetDraft) =>
    fingerprint(draft) !== draft.original;

export function setDraftItem(
    draft: BudgetDraft,
    item: BudgetEditorItem,
): BudgetDraft {
    const exists = draft.items.some(
        (current) => current.sourceKey === item.sourceKey,
    );
    return {
        ...draft,
        items: exists
            ? draft.items.map((current) =>
                  current.sourceKey === item.sourceKey ? item : current,
              )
            : [...draft.items, item],
        itemOrder: exists
            ? draft.itemOrder
            : [...draft.itemOrder, item.sourceKey],
        categoryOrder: draft.categoryOrder.includes(item.category)
            ? draft.categoryOrder
            : [...draft.categoryOrder, item.category],
    };
}

/** The insertion index is relative to the destination category, excluding the moving item. */
export function moveDraftItem(
    draft: BudgetDraft,
    key: string,
    category: string,
    index: number,
): BudgetDraft {
    const item = draft.items.find((current) => current.sourceKey === key);
    if (!item || !draft.categoryOrder.includes(category)) return draft;
    const items = draft.items.map((current) =>
        current.sourceKey === key ? { ...current, category } : current,
    );
    const order = draft.itemOrder.filter((id) => id !== key);
    const destination = order.filter(
        (id) =>
            items.find((current) => current.sourceKey === id)?.category ===
            category,
    );
    const before = destination[Math.max(0, index)];
    const position = before
        ? order.indexOf(before)
        : destination.length
          ? order.indexOf(destination[destination.length - 1]) + 1
          : draft.itemOrder.indexOf(key);
    order.splice(position, 0, key);
    return { ...draft, items, itemOrder: order };
}

/** Reuse the allocation engine so percentages and remainder savings agree with the saved plan. */
export function previewBudgetDraft(draft: BudgetDraft): AllocationPlan {
    const manual = composeBudgetPlan(
        {
            budgets: draft.items.flatMap((item) =>
                item.budget ? [item.budget] : [],
            ),
            employments: [],
            rentals: [],
            liabilities: [],
        },
        draft.base.asOf,
    );
    const originals = new Map(
        draft.base.entries.map((entry) => [entry.id, entry]),
    );
    const manualEntries = new Map(
        manual.entries.map((entry) => [entry.id, entry]),
    );
    const entries = draft.items.flatMap((item) => {
        const entry =
            manualEntries.get(item.sourceKey) ?? originals.get(item.sourceKey);
        if (!entry) return [];
        return [
            {
                ...entry,
                matching: originals.get(item.sourceKey)?.matching,
                priority: item.priority,
            },
        ];
    });
    const active = entries.filter(
        (entry) => entry.active && entry.currency === "AUD",
    );
    const round = (value: number) =>
        Math.round((value + Number.EPSILON) * 100) / 100;
    const total = (direction: "income" | "expense", monthly: boolean) =>
        round(
            active
                .filter((entry) => entry.direction === direction)
                .reduce(
                    (sum, entry) =>
                        sum +
                        ((entry.amount ?? 0) *
                            ANNUAL_PAYMENTS[entry.frequency]) /
                            (monthly ? 12 : 1),
                    0,
                ),
        );
    const monthlyIncome = total("income", true);
    const monthlyExpenses = total("expense", true);
    const incomplete = active.some(
        (entry) => entry.amount === null || entry.issue !== null,
    );
    return allocateBudget(
        {
            ...draft.base,
            entries,
            monthlyIncome,
            monthlyExpenses,
            annualIncome: total("income", false),
            annualExpenses: total("expense", false),
            monthlyAvailable: incomplete
                ? null
                : round(monthlyIncome - monthlyExpenses),
            incomplete,
        },
        draft.items,
        draft.base.allocations,
        draft.base.accounts,
        draft.base.goals,
        Object.fromEntries(
            draft.base.entries
                .filter(
                    (entry) =>
                        entry.source === "employment" ||
                        entry.source === "rental",
                )
                .map((entry) => [entry.id, entry.accountId]),
        ),
    );
}
