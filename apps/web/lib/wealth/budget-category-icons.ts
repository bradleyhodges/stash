import "server-only";
import type { SupabaseClient } from "@repo/database/server";
import { readTransactionCategories } from "@repo/database/transactions/categories";
import { icons } from "@tabler/icons-react";
import { createElement, type ReactNode } from "react";

/** Resolve import names on the server; unknown names leave the heading text-only. */
export function renderCategoryIcon(name: string | null): ReactNode {
    const key = name?.trim();
    if (!key || !Object.hasOwn(icons, key)) return null;
    return createElement(icons[key as keyof typeof icons], {
        "aria-hidden": true,
        focusable: false,
        size: 18,
        stroke: 1.75,
        className: "size-[18px] shrink-0",
    });
}

/** Keep the icon catalogue on the server and send only this owner's configured category SVGs. */
export async function readBudgetCategoryIcons(
    user: string,
    signal?: AbortSignal,
    db?: SupabaseClient,
): Promise<Record<string, ReactNode>> {
    const rows = await readTransactionCategories(user, db, signal);
    const result = new Map<string, ReactNode>();
    for (const row of rows) {
        const svg = renderCategoryIcon(row.tablerIcon ?? null);
        if (svg) result.set(row.name, svg);
    }
    return Object.fromEntries(result);
}
