import "server-only";

import { getDatabase } from "@repo/database/drizzle/client";
import { queryRows, type SQL } from "@repo/database/drizzle/query";
import { queryTimeout } from "@repo/database/query";

/** Execute typed Drizzle selections with the shared timeout and cancellation boundary. */
export function runQuery<T extends Record<string, unknown>>(
    query: PromiseLike<T[]> & { getSQL(): SQL },
    signal?: AbortSignal,
): Promise<T[]> {
    return queryRows<T>(getDatabase(), query.getSQL(), queryTimeout(signal));
}
