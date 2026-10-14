import "server-only";
import { queryData, queryTimeout } from "../query";
import type { SupabaseClient } from "../server";
import {
    BUDGET_COLUMNS,
    type BudgetEditorState,
    DEFAULT_BUDGET_COLUMNS,
} from "./editor-types";
import { DEFAULT_PAYDAY_SOURCE } from "./payday-options";

export async function readBudgetEditor(
    client: SupabaseClient,
    user: string,
    signal?: AbortSignal,
): Promise<BudgetEditorState> {
    const row = queryData(
        await client
            .from("budget_editor_state")
            .select("*")
            .eq("user", user)
            .abortSignal(queryTimeout(signal))
            .maybeSingle(),
    );
    return {
        revision: row?.revision ?? "initial",
        categoryOrder: row?.category_order ?? [],
        itemOrder: row?.item_order ?? [],
        showCategoryTotals: row?.show_category_totals ?? false,
        showCents: row?.show_cents ?? true,
        paydaySource: row?.payday_source ?? DEFAULT_PAYDAY_SOURCE,
        visibleColumns: row
            ? BUDGET_COLUMNS.filter((c) => row.visible_columns.includes(c))
            : [...DEFAULT_BUDGET_COLUMNS],
    };
}
