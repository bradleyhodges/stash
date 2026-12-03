import "server-only";

import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type postgres from "postgres";

export type { SQL } from "drizzle-orm";
export { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
export { PgDialect } from "drizzle-orm/pg-core";

const dialect = new PgDialect();

/** Typed SQL projections can execute on a pool or on a single transaction connection. */
export interface DatabaseReader {
    $client: Pick<postgres.Sql, "unsafe">;
}

/** Execute parameterized Drizzle SQL with actual PostgreSQL cancellation on abort. */
export async function queryRows<T extends Record<string, unknown>>(
    db: DatabaseReader,
    statement: SQL,
    signal?: AbortSignal,
): Promise<T[]> {
    signal?.throwIfAborted();
    const compiled = dialect.sqlToQuery(statement);
    const query = db.$client.unsafe<T[]>(
        compiled.sql,
        compiled.params as postgres.ParameterOrJSON<never>[],
    );
    let cancellation: Promise<void> | undefined;
    let cancellationFailure: unknown;
    let result: { ok: true; rows: T[] } | { ok: false; error: unknown };
    const cancel = () => {
        // The pinned driver patch returns this transport promise instead of discarding it.
        cancellation = Promise.resolve(query.cancel()).catch((error) => {
            cancellationFailure = error;
        });
    };
    signal?.addEventListener("abort", cancel, { once: true });
    try {
        const rows = await query;
        signal?.throwIfAborted();
        result = { ok: true, rows: [...rows] };
    } catch (error) {
        result = { ok: false, error };
    } finally {
        signal?.removeEventListener("abort", cancel);
    }
    await cancellation;
    const cancelledByServer =
        !result.ok &&
        result.error &&
        typeof result.error === "object" &&
        "code" in result.error &&
        result.error.code === "57014";
    if (cancellationFailure && !cancelledByServer) {
        throw new AggregateError(
            [cancellationFailure, ...(!result.ok ? [result.error] : [])],
            "database_cancellation_failed",
        );
    }
    if (!result.ok) throw result.error;

    return result.rows;
}

/** Fetch an optional unique row; duplicate results indicate a broken query contract. */
export async function queryOne<T extends Record<string, unknown>>(
    db: DatabaseReader,
    statement: SQL,
    signal?: AbortSignal,
): Promise<T | null> {
    const rows = await queryRows<T>(db, statement, signal);
    if (rows.length > 1) throw new Error("database_expected_unique_row");

    return rows[0] ?? null;
}

/** A JSON projection preserves the existing numeric and ISO-date DTO boundary. */
export async function queryResult<T>(
    db: DatabaseReader,
    statement: SQL,
    signal?: AbortSignal,
) {
    const row = await queryOne<{ data: T[]; count?: number }>(
        db,
        statement,
        signal,
    );

    return {
        data: row?.data ?? [],
        count: row?.count ?? null,
        error: null,
    };
}

/** Optional singleton DTO projection with duplicate detection. */
export async function queryRecordResult<T>(
    db: DatabaseReader,
    statement: SQL,
    signal?: AbortSignal,
) {
    const result = await queryResult<T>(db, statement, signal);
    if (result.data.length > 1) throw new Error("database_expected_unique_row");

    return { ...result, data: result.data[0] ?? null };
}

export interface DtoPageOptions {
    offset?: number;
    limit?: number;
    signal?: AbortSignal;
    count?: boolean;
}

/** Bound an explicit SQL projection and compute its total within the same database snapshot. */
export function queryDtoPage<T>(
    db: DatabaseReader,
    source: SQL,
    options: DtoPageOptions = {},
) {
    const offset = options.offset ?? 0;
    const limit = options.limit ?? 10001;
    if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 10001
    ) {
        throw new Error("database_invalid_page");
    }

    return queryResult<T>(
        db,
        sql`with candidates as (${source}), page as (select * from candidates limit ${limit} offset ${offset})
        select coalesce(json_agg(page), '[]'::json) as data ${options.count ? sql`, (select count(*)::integer from candidates) as count` : sql``} from page`,
        options.signal,
    );
}
