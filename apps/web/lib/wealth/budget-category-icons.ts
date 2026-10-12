import "server-only";
import { collectRows, queryTimeout } from "@repo/database/query";
import {
    createSupabaseServiceClient,
    type SupabaseClient,
} from "@repo/database/server";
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
    const client = db ?? (await createSupabaseServiceClient());
    const rows = await collectRows((from, to) =>
        client
            .from("redbark_category")
            .select(
                "name,tabler_icon,archived,user_redbark!redbark_category_user_redbark_id_fkey!inner(user)",
            )
            .eq("user_redbark.user", user)
            .is("deleted_at", null)
            .order("changed_at", { ascending: false })
            .order("user_redbark_id")
            .order("id")
            .range(from, to)
            .abortSignal(queryTimeout(signal)),
    );
    const result = new Map<string, ReactNode>();
    for (const row of rows) {
        if (!row.name || row.archived || result.has(row.name)) continue;
        const svg = renderCategoryIcon(row.tabler_icon);
        if (svg) result.set(row.name, svg);
    }
    return Object.fromEntries(result);
}
