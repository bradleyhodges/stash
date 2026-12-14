import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { ANNUAL_PAYMENTS } from "@repo/database/budget/schedule";
import type {
    AllocationPlan,
    RoutedEntry,
} from "@repo/shared/budget/allocation-types";
import {
    type BudgetColumn,
    type BudgetEditorItem,
    type BudgetItemsSaveResult,
    DEFAULT_BUDGET_COLUMNS,
    DEFAULT_BUDGET_PRIORITY,
} from "@repo/shared/budget/editor-types";
import type { BillMatchingRule } from "@repo/shared/budget-matching/types";
import type { Budget } from "@repo/shared/wealth/types";

import {
    BUDGET_INCOME_GROUP,
    budgetCategoryNames,
    budgetGroupId,
} from "./budget-categories";

export interface BudgetDraft {
    base: AllocationPlan;
    items: BudgetEditorItem[];
    categoryOrder: string[];
    itemOrder: string[];
    original: string;
    matchingRules: BillMatchingRule[];
    deletedBudgetIds: string[];
    visibleColumns: BudgetColumn[];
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
    additionalDates,
    excludedDates,
}: Budget) {
    return {
        id,
        name,
        direction,
        amount,
        currency,
        frequency,
        nextDue,
        ...(additionalDates !== undefined ? { additionalDates } : {}),
        ...(excludedDates !== undefined ? { excludedDates } : {}),
    };
}

function fingerprint(
    draft: Pick<
        BudgetDraft,
        | "items"
        | "categoryOrder"
        | "itemOrder"
        | "matchingRules"
        | "deletedBudgetIds"
        | "visibleColumns"
    >,
) {
    return JSON.stringify([
        draft.items,
        draft.categoryOrder,
        draft.itemOrder,
        draft.matchingRules,
        draft.deletedBudgetIds,
        draft.visibleColumns,
    ]);
}

/** Freeze the server snapshot so background refreshes cannot overwrite unsaved edits. */
export function createBudgetDraft(
    plan: AllocationPlan,
    visibleColumns = plan.editor?.visibleColumns ?? DEFAULT_BUDGET_COLUMNS,
): BudgetDraft {
    const items = plan.entries.map<BudgetEditorItem>((entry) => ({
        sourceKey: entry.id,
        category: entry.category,
        merchant: entry.merchant,
        payeeId: entry.payeeId ?? null,
        description: entry.description ?? "",
        tags: entry.tags ?? [],
        accountId:
            entry.source === "employment" || entry.source === "rental"
                ? null
                : entry.accountId,
        fundingSourceKey: entry.fundingSourceKey,
        priority: entry.priority ?? DEFAULT_BUDGET_PRIORITY,
        ...(entry.source === "liability"
            ? { extraMonthlyPayment: entry.extraMonthlyPayment ?? 0 }
            : {}),
        showInBillsCalendar: entry.showInBillsCalendar ?? true,
        notifyUpcomingPayments: entry.notifyUpcomingPayments ?? false,
        ...(entry.budget ? { budget: editableBudget(entry.budget) } : {}),
    }));
    const keys = new Set(items.map((item) => item.sourceKey));
    const draft = {
        base: plan,
        items,
        categoryOrder: budgetCategoryNames(plan),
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
        visibleColumns: [...visibleColumns],
    };
    // Match displayed groups so a drag without a visible move leaves the draft clean.
    draft.itemOrder = Object.values(budgetDraftGroups(draft)).flat();
    draft.original = fingerprint(draft);

    return draft;
}

export const draftChanged = (draft: BudgetDraft) =>
    fingerprint(draft) !== draft.original;

type BudgetDueFields = Pick<Budget, "frequency" | "nextDue">;

/** Identifies edits that leave the displayed date and cadence as supplied by the plan. */
const keepsBudgetSchedule = (
    budget: BudgetDueFields,
    original?: Budget,
): boolean =>
    original?.nextDue === budget.nextDue &&
    original.frequency === budget.frequency;

/** Preserves the saved cadence anchor when a form submits the unchanged projected date. */
export const budgetDueDateForSave = (
    budget: BudgetDueFields,
    original?: RoutedEntry,
): string =>
    original?.schedule && keepsBudgetSchedule(budget, original.budget)
        ? original.schedule.anchor
        : budget.nextDue;

/** Unchanged rows keep their server values and avoid taking a savepoint for every displayed item. */
export const changedBudgetItems = (draft: BudgetDraft): BudgetEditorItem[] => {
    const original = new Map(
        createBudgetDraft(draft.base).items.map((item) => [
            item.sourceKey,
            JSON.stringify(item),
        ]),
    );
    const entries = new Map(
        draft.base.entries.map((entry) => [entry.id, entry]),
    );

    // Send the saved anchor for other edits so advancing an occurrence cannot shift its cadence
    return draft.items
        .filter((item) => original.get(item.sourceKey) !== JSON.stringify(item))
        .map((item) =>
            item.budget
                ? {
                      ...item,
                      budget: {
                          ...item.budget,
                          nextDue: budgetDueDateForSave(
                              item.budget,
                              entries.get(item.sourceKey),
                          ),
                      },
                  }
                : item,
        );
};

/** Advance the saved baseline without dropping rejected items, rules or deletions. */
export function rebaseBudgetDraft(
    draft: BudgetDraft,
    result: BudgetItemsSaveResult,
): BudgetDraft {
    let saved = createBudgetDraft(draft.base, draft.visibleColumns);
    const accepted = new Set(result.savedSourceKeys);
    const deletedBudgetIds = new Set(result.deletedBudgetIds);
    const savedRuleIds = new Set(result.savedRuleIds);
    for (const item of draft.items)
        if (accepted.has(item.sourceKey)) saved = setDraftItem(saved, item);
    const deleted = new Set(
        result.deletedBudgetIds.map((id) => `budget:${id}`),
    );
    saved = {
        ...saved,
        items: saved.items.filter((item) => !deleted.has(item.sourceKey)),
    };
    const savedKeys = new Set(saved.items.map((item) => item.sourceKey));
    const itemOrder = [
        ...new Set([
            ...draft.itemOrder.filter((key) => savedKeys.has(key)),
            ...saved.items.map((item) => item.sourceKey),
        ]),
    ];
    const base = previewBudgetDraft(saved);
    base.editor = {
        revision: result.revision,
        categoryOrder: draft.categoryOrder,
        itemOrder,
        visibleColumns: draft.visibleColumns,
        showCategoryTotals: draft.base.editor?.showCategoryTotals ?? false,
        showCents: draft.base.editor?.showCents ?? true,
        paydaySource: draft.base.editor?.paydaySource ?? "all:fortnight",
    };
    const baseline = createBudgetDraft(base);

    return {
        ...draft,
        base,
        original: baseline.original,
        deletedBudgetIds: draft.deletedBudgetIds.filter(
            (id) => !deletedBudgetIds.has(id),
        ),
        matchingRules: draft.matchingRules.filter(
            (rule) => !savedRuleIds.has(rule.id),
        ),
    };
}

/** Preserve income order across its source categories, including after a saved reload. */
export function budgetDraftGroups(
    draft: BudgetDraft,
): Record<string, string[]> {
    const directions = new Map(
        draft.base.entries.map((entry) => [entry.id, entry.direction]),
    );
    const groupFor = new Map(
        draft.items.map((item) => [
            item.sourceKey,
            budgetGroupId({
                category: item.category,
                direction:
                    item.budget?.direction ??
                    directions.get(item.sourceKey) ??
                    "expense",
            }),
        ]),
    );
    const groups: Record<string, string[]> = Object.fromEntries([
        [BUDGET_INCOME_GROUP, []],
        ...draft.categoryOrder.map((category) => [`category:${category}`, []]),
    ]);
    for (const key of draft.itemOrder) {
        const group = groupFor.get(key);
        if (group) {
            groups[group] ??= [];
            groups[group].push(key);
        }
    }

    return groups;
}

/** Reordering Income never rewrites a source category or changes an item's direction. */
export function reorderBudgetDraft(
    draft: BudgetDraft,
    groups: Record<string, string[]>,
): BudgetDraft {
    const income = new Set(budgetDraftGroups(draft)[BUDGET_INCOME_GROUP]);
    const categoryFor = new Map<string, string>();
    for (const [group, keys] of Object.entries(groups)) {
        for (const key of keys) {
            if (income.has(key) !== (group === BUDGET_INCOME_GROUP))
                return draft;
            if (group !== BUDGET_INCOME_GROUP)
                categoryFor.set(key, group.slice(9));
        }
    }

    return {
        ...draft,
        items: draft.items.map((item) => ({
            ...item,
            category: categoryFor.get(item.sourceKey) ?? item.category,
        })),
        itemOrder: Object.values(groups).flat(),
    };
}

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
export const previewBudgetDraft = (draft: BudgetDraft): AllocationPlan => {
    const originals = new Map(
        draft.base.entries.map((entry) => [entry.id, entry]),
    );

    // Rebuild the draft schedules from their saved anchors unless the user changed a schedule
    const manual = composeBudgetPlan(
        {
            budgets: draft.items.flatMap((item) =>
                item.budget
                    ? [
                          {
                              ...item.budget,
                              nextDue: budgetDueDateForSave(
                                  item.budget,
                                  originals.get(item.sourceKey),
                              ),
                          },
                      ]
                    : [],
            ),
            employments: [],
            rentals: [],
            liabilities: [],
        },
        draft.base.asOf,
        draft.base.currency,
    );
    const manualEntries = new Map(
        manual.entries.map((entry) => [entry.id, entry]),
    );
    const entries = draft.items.flatMap((item) => {
        const original = originals.get(item.sourceKey);
        const entry = manualEntries.get(item.sourceKey) ?? original;
        if (!entry) return [];

        // Keep the projected field value and the matched cadence during unrelated edits
        const retainedPayment =
            item.budget &&
            original &&
            keepsBudgetSchedule(item.budget, original.budget) &&
            item.budget.direction === original.direction &&
            item.budget.currency === original.currency
                ? original.lastMatchedPaymentDate
                : undefined;
        return [
            {
                ...entry,
                ...(item.budget &&
                    entry.budget && {
                        budget: {
                            ...entry.budget,
                            nextDue: item.budget.nextDue,
                        },
                        lastMatchedPaymentDate: retainedPayment,
                    }),
                matching: original?.matching,
                priority: item.priority,
            },
        ];
    });
    const active = entries.filter(
        (entry) => entry.active && entry.currency === draft.base.currency,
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
        draft.base.categories,
    );
};
