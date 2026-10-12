import "server-only";
import { DomainError, queryData, queryTimeout } from "../query";
import type { SupabaseClient } from "../server";
import type { Tables } from "../types/supabase";

type OwnedTable =
    | "property"
    | "vehicle"
    | "other_asset"
    | "liability"
    | "employment"
    | "rental_income"
    | "holding"
    | "budget"
    | "budget_allocation"
    | "wealth_goal"
    | "super_account"
    | "stripe_connection";

export function unavailable(): never {
    throw new DomainError(
        "This record is unavailable or no longer exists.",
        404,
    );
}

/** The table allowlist is internal; a URL can never select an arbitrary table. */
export async function ownedRecord<T extends OwnedTable>(
    db: SupabaseClient,
    table: T,
    user: string,
    id: string,
): Promise<Tables<T>> {
    const collection: OwnedTable = table;
    const result = await db
        .from(collection)
        .select("*")
        .eq("user", user)
        .eq("id", id)
        .abortSignal(queryTimeout())
        .maybeSingle();
    if (result.error?.code === "22P02") unavailable();
    const row = queryData(result);
    if (!row || ("deleted_at" in row && row.deleted_at)) unavailable();
    return row as Tables<T>;
}
