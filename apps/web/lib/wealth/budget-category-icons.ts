import "server-only";
import { budgetCategoryCatalogue } from "@repo/database/budget/categories";
import type { DatabaseClient } from "@repo/database/drizzle/client";
import { readTransactionCategories } from "@repo/database/transactions/categories";
import { icons } from "@tabler/icons-react";
import { createElement, type ReactNode } from "react";

/** Resolve import names on the server; unknown names leave the heading text-only. */
export function renderCategoryIcon(
    name: string | null,
    color: string | null,
): ReactNode {
    const key = name?.trim();
    if (!key || !Object.hasOwn(icons, key)) return null;

    return createElement(icons[key as keyof typeof icons], {
        "aria-hidden": true,
        focusable: false,
        size: 18,
        stroke: 2,
        className: "size-[18px] shrink-0",
        style: {
            color: color ?? "currentColor",
        } as React.CSSProperties,
    });
}

/** Keep the icon catalogue on the server and send only this owner's configured category SVGs. */
export async function readBudgetCategoryIcons(
    user: string,
    signal?: AbortSignal,
    db?: DatabaseClient,
): Promise<Record<string, { icon: ReactNode; color: string | null }>> {
    const rows = await readTransactionCategories(user, db, signal);
    const result = new Map<string, { icon: ReactNode; color: string | null }>();

    for (const row of budgetCategoryCatalogue(rows)) {
        const svg = renderCategoryIcon(row.tablerIcon ?? null, row.colour);
        if (svg) result.set(row.name, { icon: svg, color: row.colour });
    }

    return Object.fromEntries(result);
}
