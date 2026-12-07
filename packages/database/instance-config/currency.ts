import "server-only";

import { type DatabaseReader, queryOne, sql } from "../drizzle/query";
import { queryTimeout } from "../query";
import { createDatabaseClient } from "../server";
import type { Transaction } from "../transaction";
import { InstanceConfigError } from "./resolve";
import { instanceConfigFields } from "./schema";

/** Read fresh reporting configuration using the caller's bounded database context. */
export const readReportingCurrency = async (
    client?: DatabaseReader,
    signal?: AbortSignal,
): Promise<string> => {
    signal?.throwIfAborted();
    if (process.env.STASH_CURRENCY !== undefined)
        return effectiveCurrency(undefined);

    // Read only the reporting field so credential decryption cannot block this operation
    const db = client ?? (await createDatabaseClient());
    const row = await queryOne<{ currency: string }>(
        db,
        sql`select currency from stash.instance_config where singleton`,
        queryTimeout(signal),
    );

    return effectiveCurrency(row?.currency);
};

/** Keep configuration stable until the financial write commits; explicit environment values still win. */
export const readReportingCurrencyInTransaction = async (
    transaction: Transaction,
): Promise<string> => {
    if (process.env.STASH_CURRENCY !== undefined)
        return effectiveCurrency(undefined);

    // Hold the configured currency stable for the surrounding financial write
    const [row] = await transaction<{ currency: string }[]>`
        select currency from stash.instance_config where singleton for share`;

    return effectiveCurrency(row?.currency);
};

/** Validate the effective public currency without loading or decrypting credentials. */
const effectiveCurrency = (stored: string | undefined): string => {
    const value = process.env.STASH_CURRENCY ?? stored;
    const parsed = instanceConfigFields.shape.currency.safeParse(value);
    if (value === undefined || !parsed.success)
        throw new InstanceConfigError(
            "Default currency is unavailable or invalid",
            503,
        );

    return parsed.data;
};
