import type { RoutedEntry } from "@repo/shared/budget/allocation-types";
import type { BudgetEditorItem } from "@repo/shared/budget/editor-types";
import type { BillMatchingRule } from "@repo/shared/budget-matching/types";
import type { Dispatch, SetStateAction } from "react";
import type { useBillMatchingRules } from "@/lib/wealth/bill-matching";
import type { useBudgetEditor, useBudgetPagePlan } from "../../plan-provider";

/** The draft and editor actions shared by the budget item panels. */
export interface BudgetItemFieldContext {
    item: BudgetEditorItem;
    entry: RoutedEntry | undefined;
    currency: string;
    amountVersion: number;
    initialAmount: number;
    updateBudget: (
        change: Partial<NonNullable<BudgetEditorItem["budget"]>>,
    ) => void;
    update: (change: Partial<BudgetEditorItem>) => void;
    existingRule: BillMatchingRule | undefined;
    setLocalRule: Dispatch<SetStateAction<BillMatchingRule | null>>;
    categories: string[];
    plan: NonNullable<ReturnType<typeof useBudgetPagePlan>["data"]>;
    sourceAccount: boolean;
    rules: ReturnType<typeof useBillMatchingRules>;
    localRule: BillMatchingRule | null;
    setInitialAmount: Dispatch<SetStateAction<number>>;
    setAmountVersion: Dispatch<SetStateAction<number>>;
    editor: ReturnType<typeof useBudgetEditor>;
    eligibleForAcceleratedPayoff: boolean | null | undefined;
    setPendingTag: Dispatch<SetStateAction<boolean>>;
}
