import "server-only";

import { queryDtoPage, sql } from "../drizzle/query";
import { DomainError, queryData } from "../query";
import type { DatabaseClient } from "../server";
import type {
    AccountRow,
    EmployerRow,
    PropertyRow,
    RentalRow,
} from "./projections";

export const byId = <T extends { id: string }>(rows: T[]) =>
    [...rows].sort((a, b) => a.id.localeCompare(b.id, "en-US"));
export const unique = <T extends { id: string }>(rows: T[]) => [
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
function choiceFilter(options: ChoiceOptions) {
    return sql`${options.ids ? sql`and t.id = any(${sql.param(options.ids)})` : sql``} ${options.active ? sql`and t.deleted_at is null` : sql``}`;
}
function pageOptions(options: ChoiceOptions) {
    return {
        offset: options.from,
        limit:
            options.to === undefined
                ? 10001
                : options.to - (options.from ?? 0) + 1,
        count: true,
        signal: options.signal,
    };
}
export function incomeAccountsQuery(
    db: DatabaseClient,
    user: string,
    options: ChoiceOptions = {},
) {
    return queryDtoPage<AccountRow>(
        db,
        sql`select t.id,t.name,t.nickname,t.currency,t.institution_name,t.institution_logo,t.user_redbark_id from stash.redbark_account t join stash.user_redbark u on u.id=t.user_redbark_id where t."user"=${user} and u."user"=${user} ${choiceFilter(options)} order by t.id desc`,
        pageOptions(options),
    );
}
export function incomePropertiesQuery(
    db: DatabaseClient,
    user: string,
    options: ChoiceOptions = {},
) {
    return queryDtoPage<PropertyRow>(
        db,
        sql`select t.id,t.name,t.currency from stash.property t where t."user"=${user} ${choiceFilter(options)} order by t.id desc`,
        pageOptions(options),
    );
}
export function incomeRentalsQuery(
    db: DatabaseClient,
    user: string,
    options: ChoiceOptions = {},
) {
    return queryDtoPage<RentalRow & { property: PropertyRow }>(
        db,
        sql`select t.id,t.name,t.property_id,t.amount,t.currency,t.frequency,t.start_date,t.end_date,t.next_due,t.linked_account,t.payment_provider,t.payment_start_date,json_build_object('id',p.id,'name',p.name,'currency',p.currency) as property from stash.rental_income t join stash.property p on p.id=t.property_id where t."user"=${user} and p."user"=${user} ${options.activeProperty ? sql`and p.deleted_at is null` : sql``} ${choiceFilter(options)} order by t.id desc`,
        pageOptions(options),
    );
}
/** Shared employers require an active employment belonging to this owner. */
export function incomeEmployersQuery(
    db: DatabaseClient,
    user: string,
    options: ChoiceOptions = {},
) {
    return queryDtoPage<EmployerRow>(
        db,
        sql`select t.id,t.legal_name,t.au_abn,t.domain,t."user" from stash.employer t where (t."user"=${user} or (t."user" is null and exists (select 1 from stash.employment e where e.employer=t.id and e."user"=${user} and e.deleted_at is null))) and t.deleted_at is null ${choiceFilter(options)} order by t.id desc`,
        pageOptions(options),
    );
}

interface PageResult<T> {
    data: T[] | null;
    error: { code: string } | null;
    count: number | null;
}

/** Fetch only the requested page, retaining the previous bounded-view failure contract. */
export async function incomePage<T>(
    fetch: (from: number, to: number) => PromiseLike<PageResult<T>>,
    page: number,
    limit: number,
    maximum = 10000,
) {
    const result = await fetch((page - 1) * limit, page * limit - 1);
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
        rows,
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
        error: { code: string } | null;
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
    db: DatabaseClient,
    user: string,
    ids: (string | null)[],
    signal?: AbortSignal,
) {
    return incomeReferences(ids, (batch) =>
        queryDtoPage<EmployerRow>(
            db,
            sql`select id,legal_name,au_abn,domain,"user" from stash.employer where id=any(${sql.param(batch)}) and ("user"=${user} or "user" is null)`,
            { signal },
        ),
    );
}
