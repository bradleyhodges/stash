import type { PostgrestError } from "@supabase/supabase-js";

/** Safe, actionable domain errors may cross an API boundary; database errors may not. */
export class DomainError extends Error {
    constructor(
        message: string,
        public readonly status = 409,
    ) {
        super(message);
    }
}
export const queryTimeout = (signal?: AbortSignal) =>
    signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000);
export function queryData<T>(result: {
    data: T;
    error: Pick<PostgrestError, "code"> | null;
}): T {
    if (result.error) throw new Error(`database_${result.error.code}`);
    return result.data;
}
/** Fetch complete bounded inputs for application-side calculations, never silently truncate. */
export async function collectRows<T>(
    fetchPage: (
        from: number,
        to: number,
    ) => PromiseLike<{
        data: T[] | null;
        error: Pick<PostgrestError, "code"> | null;
    }>,
    maximum = 10000,
): Promise<T[]> {
    const rows: T[] = [];
    for (let offset = 0; offset <= maximum; offset += 500) {
        const page = queryData(await fetchPage(offset, offset + 499)) ?? [];
        rows.push(...page);
        if (rows.length > maximum)
            throw new DomainError(
                "Too many records for this view. Narrow the date range or archive old records",
                422,
            );
        if (page.length < 500) return rows;
    }
    return rows;
}
export function pageRows<T>(rows: T[], page: number, limit: number) {
    return {
        rows: rows.slice((page - 1) * limit, page * limit),
        pagination: {
            page,
            limit,
            total: rows.length,
            hasMore: page * limit < rows.length,
        },
    };
}
