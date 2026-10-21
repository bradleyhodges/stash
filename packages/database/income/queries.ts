import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import { DomainError, queryData, queryTimeout } from "../query";
import type { SupabaseClient } from "../server";
import {
    ACCOUNT_COLUMNS,
    EMPLOYER_COLUMNS,
    PROPERTY_COLUMNS,
    RENTAL_PROPERTY_COLUMNS,
} from "./projections";

export const byId = <T extends { id: string }>(rows: T[]) =>
    [...rows].sort((a, b) => a.id.localeCompare(b.id, "en-US"));
export const unique = <T extends { id: string }>(rows: T[]) => [
    ...new Map(rows.map((row) => [row.id, row])).values(),
];

/** Quotes application identities for PostgREST's raw Boolean filter syntax. */
export const ownerOrShared = (user: string) =>
    `user.eq.${JSON.stringify(user)},user.is.null`;

export function incomeAccountsQuery(db: SupabaseClient, user: string) {
    return db
        .from("redbark_account")
        .select(ACCOUNT_COLUMNS, { count: "exact" })
        .eq("user", user)
        .eq("user_redbark.user", user);
}

export function incomePropertiesQuery(db: SupabaseClient, user: string) {
    return db
        .from("property")
        .select(PROPERTY_COLUMNS, { count: "exact" })
        .eq("user", user);
}

export function incomeRentalsQuery(db: SupabaseClient, user: string) {
    return db
        .from("rental_income")
        .select(RENTAL_PROPERTY_COLUMNS, { count: "exact" })
        .eq("user", user)
        .eq("property.user", user);
}

/** Shared employers are selectable only while an owned active job references them. */
export function incomeEmployersQuery(db: SupabaseClient, user: string) {
    return db
        .from("employer")
        .select(`${EMPLOYER_COLUMNS},employment!employment_employer_fkey()`, {
            count: "exact",
        })
        .eq("employment.user", user)
        .is("employment.deleted_at", null)
        .or(
            `user.eq.${JSON.stringify(user)},and(user.is.null,employment.not.is.null)`,
        )
        .is("deleted_at", null);
}

type PageResult<T> = {
    data: T[] | null;
    error: Pick<PostgrestError, "code"> | null;
    count: number | null;
};

/** Fetch only the requested page, retaining the previous bounded-view failure contract. */
export async function incomePage<T>(
    fetch: (from: number, to: number) => PromiseLike<PageResult<T>>,
    page: number,
    limit: number,
    maximum = 10000,
) {
    let result = await fetch((page - 1) * limit, page * limit - 1);
    const outsideRange = result.error?.code === "PGRST103";
    // PostgREST rejects offsets beyond the end; recover the exact total without a full read.
    if (outsideRange) result = await fetch(0, 0);
    const rows = queryData(result) ?? [];
    if (result.count === null)
        throw new DomainError(
            "Income pagination is temporarily unavailable",
            503,
        );
    if (result.count > maximum)
        throw new DomainError(
            "Too many records for this view. Narrow the date range or archive old records",
            422,
        );
    return {
        rows: outsideRange ? [] : rows,
        pagination: {
            page,
            limit,
            total: result.count,
            hasMore: page * limit < result.count,
        },
    };
}

/** References are already authorized by owned source rows; enforce ownership again at lookup. */
export async function incomeReferences<T>(
    ids: (string | null)[],
    fetch: (ids: string[]) => PromiseLike<{
        data: T[] | null;
        error: Pick<PostgrestError, "code"> | null;
    }>,
) {
    const selected = [...new Set(ids.filter((id) => id !== null))];
    const rows: T[] = [];
    for (let offset = 0; offset < selected.length; offset += 50)
        rows.push(
            ...(queryData(await fetch(selected.slice(offset, offset + 50))) ??
                []),
        );
    return rows;
}

export function employerReferences(
    db: SupabaseClient,
    user: string,
    ids: (string | null)[],
    signal?: AbortSignal,
) {
    return incomeReferences(ids, (batch) =>
        db
            .from("employer")
            .select(EMPLOYER_COLUMNS)
            .or(ownerOrShared(user))
            .in("id", batch)
            .abortSignal(queryTimeout(signal)),
    );
}
