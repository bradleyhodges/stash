import "server-only";

import type { IncomePage } from "@repo/shared/income/types";
import { type DtoPageOptions, queryDtoPage, sql } from "../drizzle/query";
import { DomainError, queryData } from "../query";
import type { DatabaseClient } from "../server";
import type {
    AccountRow,
    EmployerRow,
    PropertyRow,
    RentalRow,
} from "./projections";

const MAX_INCOME_VIEW_ROWS = 10_000;
const INCOME_REFERENCE_BATCH_SIZE = 50;

/** Sort a copy of the records by ID for stable reference ordering. */
export const byId = <T extends { id: string }>(rows: T[]): T[] =>
    [...rows].sort((a, b) => a.id.localeCompare(b.id, "en-US"));

/** Keep the last record for each ID in first-seen key order. */
export const unique = <T extends { id: string }>(rows: T[]): T[] => [
    ...new Map(rows.map((row) => [row.id, row])).values(),
];

interface ChoiceOptions {
    from?: number;
    to?: number;
    ids?: string[];
    active?: boolean;
    activeProperty?: boolean;
    signal?: AbortSignal;
}

/** Read the caller's bank accounts for income editors and selected references. */
export const incomeAccountsQuery = (
    db: DatabaseClient,
    user: string,
    options: ChoiceOptions = {},
): ReturnType<typeof queryDtoPage<AccountRow>> => {
    return queryDtoPage<AccountRow>(
        db,
        sql`select t.id,t.name,t.nickname,t.currency,t.institution_name,t.institution_logo,t.user_redbark_id from stash.redbark_account t join stash.user_redbark u on u.id=t.user_redbark_id where t."user"=${user} and u."user"=${user} ${choiceFilter(options)} order by t.id desc`,
        pageOptions(options),
    );
};

/** Read the caller's property choices for rental income. */
export const incomePropertiesQuery = (
    db: DatabaseClient,
    user: string,
    options: ChoiceOptions = {},
): ReturnType<typeof queryDtoPage<PropertyRow>> => {
    return queryDtoPage<PropertyRow>(
        db,
        sql`select t.id,t.name,t.currency from stash.property t where t."user"=${user} ${choiceFilter(options)} order by t.id desc`,
        pageOptions(options),
    );
};

/** Read the caller's rentals along with owned property details. */
export const incomeRentalsQuery = (
    db: DatabaseClient,
    user: string,
    options: ChoiceOptions = {},
): ReturnType<typeof queryDtoPage<RentalRow & { property: PropertyRow }>> => {
    return queryDtoPage<RentalRow & { property: PropertyRow }>(
        db,
        sql`select t.id,t.name,t.property_id,t.amount,t.currency,t.frequency,t.start_date,t.end_date,t.next_due,t.linked_account,t.payment_provider,t.payment_start_date,json_build_object('id',p.id,'name',p.name,'currency',p.currency) as property from stash.rental_income t join stash.property p on p.id=t.property_id where t."user"=${user} and p."user"=${user} ${options.activeProperty ? sql`and p.deleted_at is null` : sql``} ${choiceFilter(options)} order by t.id desc`,
        pageOptions(options),
    );
};

/** Read owned employers plus shared employers linked to this owner's active employment. */
export const incomeEmployersQuery = (
    db: DatabaseClient,
    user: string,
    options: ChoiceOptions = {},
): ReturnType<typeof queryDtoPage<EmployerRow>> => {
    return queryDtoPage<EmployerRow>(
        db,
        sql`select t.id,t.legal_name,t.au_abn,t.domain,t."user" from stash.employer t where (t."user"=${user} or (t."user" is null and exists (select 1 from stash.employment e where e.employer=t.id and e."user"=${user} and e.deleted_at is null))) and t.deleted_at is null ${choiceFilter(options)} order by t.id desc`,
        pageOptions(options),
    );
};

interface PageResult<T> {
    data: T[] | null;
    error: { code: string } | null;
    count: number | null;
}

/** Read the requested page and reject views whose counts are unavailable or exceed the limit. */
export const incomePage = async <T>(
    fetch: (from: number, to: number) => PromiseLike<PageResult<T>>,
    page: number,
    limit: number,
    maximum = MAX_INCOME_VIEW_ROWS,
): Promise<{ rows: T[]; pagination: IncomePage }> => {
    const result = await fetch((page - 1) * limit, page * limit - 1);
    const rows = queryData(result) ?? [];

    // Preserve the bounded view contract before returning a partial page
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
        rows,
        pagination: {
            page,
            limit,
            total: result.count,
            hasMore: page * limit < result.count,
        },
    };
};

/** Look up distinct non-null references in bounded batches through the caller's scoped query. */
export const incomeReferences = async <T>(
    ids: (string | null)[],
    fetch: (ids: string[]) => PromiseLike<{
        data: T[] | null;
        error: { code: string } | null;
    }>,
): Promise<T[]> => {
    const selected = [...new Set(ids.filter((id) => id !== null))];
    const rows: T[] = [];
    for (
        let offset = 0;
        offset < selected.length;
        offset += INCOME_REFERENCE_BATCH_SIZE
    )
        rows.push(
            ...(queryData(
                await fetch(
                    selected.slice(
                        offset,
                        offset + INCOME_REFERENCE_BATCH_SIZE,
                    ),
                ),
            ) ?? []),
        );

    return rows;
};

/** Resolve employer references that the caller may read. */
export const employerReferences = (
    db: DatabaseClient,
    user: string,
    ids: (string | null)[],
    signal?: AbortSignal,
): Promise<EmployerRow[]> => {
    return incomeReferences(ids, (batch) =>
        queryDtoPage<EmployerRow>(
            db,
            sql`select id,legal_name,au_abn,domain,"user" from stash.employer where id=any(${sql.param(batch)}) and ("user"=${user} or "user" is null)`,
            { signal },
        ),
    );
};

/** Apply the optional selected-ID and active-record restrictions to a choice query. */
const choiceFilter = (options: ChoiceOptions): ReturnType<typeof sql> => {
    return sql`${options.ids ? sql`and t.id = any(${sql.param(options.ids)})` : sql``} ${options.active ? sql`and t.deleted_at is null` : sql``}`;
};

/** Translate zero-based inclusive bounds to a counted SQL page. */
const pageOptions = (options: ChoiceOptions): DtoPageOptions => {
    return {
        offset: options.from,
        limit:
            options.to === undefined
                ? MAX_INCOME_VIEW_ROWS + 1
                : options.to - (options.from ?? 0) + 1,
        count: true,
        signal: options.signal,
    };
};
