import "server-only";
import { collectRows, queryTimeout } from "../query";
import { createSupabaseServiceClient } from "../server";

/** Lightweight owned options, independent of the portfolio's current page. */
export async function readAssetBudgetOptions(user: string) {
    const db = await createSupabaseServiceClient();
    const signal = queryTimeout();
    return collectRows(
        (from, to) =>
            db
                .from("budget")
                .select("id,name,currency")
                .eq("user", user)
                .eq("direction", "expense")
                .is("deleted_at", null)
                .order("id")
                .range(from, to)
                .abortSignal(signal),
        2000,
    );
}
