import type { BudgetPriority } from "@repo/database/budget/editor-types";
import type { BudgetDraft } from "./budget-editor";

export type BudgetBulkAction =
    | { type: "category"; category: string }
    | { type: "priority"; priority: BudgetPriority }
    | { type: "delete" };

/** Bulk edits stay in the draft; linked source records cannot be deleted from Budget. */
export function applyBudgetBulkAction(
    draft: BudgetDraft,
    sourceKeys: string[],
    action: BudgetBulkAction,
): BudgetDraft {
    const keys = new Set(sourceKeys);
    const selected = draft.items.filter((item) => keys.has(item.sourceKey));
    if (!selected.length) return draft;
    if (action.type === "priority")
        return {
            ...draft,
            items: draft.items.map((item) =>
                keys.has(item.sourceKey)
                    ? { ...item, priority: action.priority }
                    : item,
            ),
        };
    if (action.type === "category") {
        if (!draft.categoryOrder.includes(action.category)) return draft;
        const moved = new Set(
            selected
                .filter((item) => item.category !== action.category)
                .map((item) => item.sourceKey),
        );
        if (!moved.size) return draft;
        const items = draft.items.map((item) =>
            moved.has(item.sourceKey)
                ? { ...item, category: action.category }
                : item,
        );
        const categories = new Map(
            items.map((item) => [item.sourceKey, item.category]),
        );
        const order = [
            ...draft.itemOrder.filter((key) => !moved.has(key)),
            ...draft.itemOrder.filter((key) => moved.has(key)),
        ];
        return {
            ...draft,
            items,
            itemOrder: draft.categoryOrder.flatMap((category) =>
                order.filter((key) => categories.get(key) === category),
            ),
        };
    }
    if (
        selected.some(
            (item) => !item.budget || !item.sourceKey.startsWith("budget:"),
        )
    )
        return draft;
    const persisted = new Set(
        draft.base.entries
            .filter((entry) => entry.budget)
            .map((entry) => entry.id),
    );
    return {
        ...draft,
        items: draft.items
            .filter((item) => !keys.has(item.sourceKey))
            .map((item) =>
                item.fundingSourceKey && keys.has(item.fundingSourceKey)
                    ? { ...item, fundingSourceKey: null }
                    : item,
            ),
        itemOrder: draft.itemOrder.filter((key) => !keys.has(key)),
        matchingRules: draft.matchingRules.filter(
            (rule) => !keys.has(rule.sourceKey),
        ),
        deletedBudgetIds: [
            ...new Set([
                ...draft.deletedBudgetIds,
                ...selected.flatMap((item) =>
                    persisted.has(item.sourceKey) && item.budget
                        ? [item.budget.id]
                        : [],
                ),
            ]),
        ],
    };
}
