import "server-only";

import {
    BUDGET_COLUMNS,
    type BudgetEditorState,
    DEFAULT_BUDGET_COLUMNS,
} from "@repo/shared/budget/editor-types";
import { type DatabaseReader, queryRecordResult, sql } from "../drizzle/query";
import { queryData, queryTimeout } from "../query";
import type { DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import { DEFAULT_PAYDAY_SOURCE } from "./payday-options";

/** Reads owner-specific editor preferences and supplies the initial defaults. */
export const readBudgetEditor = async (
    client: DatabaseReader,
    user: string,
    signal?: AbortSignal,
): Promise<BudgetEditorState> => {
    const row = queryData(
        await queryRecordResult<
            Pick<
                Tables<"budget_editor_state">,
                | "revision"
                | "category_order"
                | "item_order"
                | "show_category_totals"
                | "show_cents"
                | "payday_source"
                | "visible_columns"
            >
        >(
            client,
            sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."revision", t."category_order", t."item_order", t."show_category_totals", t."show_cents", t."payday_source", t."visible_columns" from stash."budget_editor_state" t  where t."user" = ${user} limit ${2} offset ${0}) q`,
            queryTimeout(signal),
        ),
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
};

/** Check a composed plan's revision without loading the editor's order arrays again. */
export const readBudgetRevision = async (
    client: DatabaseClient,
    user: string,
    signal?: AbortSignal,
): Promise<string> => {
    const row = queryData(
        await queryRecordResult<
            Pick<Tables<"budget_editor_state">, "revision">
        >(
            client,
            sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."revision" from stash."budget_editor_state" t  where t."user" = ${user} limit ${2} offset ${0}) q`,
            queryTimeout(signal),
        ),
    );

    return row?.revision ?? "initial";
};
