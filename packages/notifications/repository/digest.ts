import "server-only";

import { decimalUnits, fromDecimalUnits } from "@repo/database/decimal";
import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, sql } from "@repo/database/drizzle/query";
import type { wealth_snapshotInStash } from "@repo/database/drizzle/schema";
import { z } from "zod/v4";
import {
    calendarParts,
    type Digest,
    digestSchema,
    priorMonth,
} from "../digest";
import { NotificationError } from "../errors";
import {
    accountCount,
    addDays,
    type Spend,
    spending,
    sumSpend,
} from "./spending";

const DIGEST_LEADER_COUNT = 3;

/**
 * Builds the AUD spending and wealth digest for a completed reporting month.
 *
 * @param user - The owner of the spending and wealth records.
 * @param month - The month as its first day in ISO calendar format.
 * @param signal - Optional cancellation for database reads.
 *
 * @returns The validated digest with figures and data coverage notes.
 *
 * @throws {NotificationError} If the requested date is outside the completed reporting months.
 */
export const buildDigest = async (
    user: string,
    month: string,
    signal?: AbortSignal,
): Promise<Digest> => {
    // Reject incomplete months using the same reporting calendar as the ledger
    z.iso.date().parse(month);
    if (
        !month.endsWith("-01") ||
        month < "2000-01-01" ||
        month > priorMonth(calendarParts(new Date(), "Australia/Perth").date)
    )
        throw new NotificationError("Choose a completed month");

    const next = new Date(`${month}T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const end = addDays(next.toISOString().slice(0, 10), -1);

    // Compare the prior month's spending and look for both month-end wealth balances
    const db = getDatabase();
    const [rows, accounts, opening, closing] = await Promise.all([
        spending(user, priorMonth(month), end, signal),
        accountCount(user, signal),
        queryOne<typeof wealth_snapshotInStash.$inferSelect>(
            db,
            sql`select date,assets,super,liabilities,incomplete,excluded_currencies from stash.wealth_snapshot where "user"=${user} and currency='AUD' and date=${addDays(month, -1)} order by created_at desc limit 1`,
            signal,
        ),
        queryOne<typeof wealth_snapshotInStash.$inferSelect>(
            db,
            sql`select date,assets,super,liabilities,incomplete,excluded_currencies from stash.wealth_snapshot where "user"=${user} and currency='AUD' and date>=${month} and date<=${end} order by date desc,created_at desc limit 1`,
            signal,
        ),
    ]);

    // Keep unreadable amounts and other currencies in the coverage counts only
    const current = rows.filter((r) => r.day >= month);
    const purchasesInAud = current.filter(
        (r) => r.currency === "AUD" && r.amount !== null,
    );
    const purchases = [...purchasesInAud]
        .sort(
            (a, b) =>
                (b.amount ?? 0) - (a.amount ?? 0) ||
                a.day.localeCompare(b.day) ||
                a.merchant.localeCompare(b.merchant, "en-US"),
        )
        .slice(0, DIGEST_LEADER_COUNT)
        .map((r) => ({ name: r.merchant, amount: r.amount ?? 0, date: r.day }));

    return digestSchema.parse({
        month,
        end,
        currency: "AUD",
        spend: sumSpend(purchasesInAud),
        previousSpend: sumSpend(
            rows.filter(
                (r) =>
                    r.day < month && r.currency === "AUD" && r.amount !== null,
            ),
        ),
        count: purchasesInAud.length,
        accountCount: accounts,
        excludedCurrencies: [
            ...new Set(
                current
                    .filter((r) => r.currency !== "AUD")
                    .map((r) => r.currency),
            ),
        ].sort(),
        unknownAmounts: current.filter((r) => r.amount === null).length,
        observedAt: current.reduce<string | null>(
            (date, r) => (!date || r.observedAt > date ? r.observedAt : date),
            null,
        ),
        opening: snapshot(opening),
        closing: snapshot(closing),
        categories: leaders(purchasesInAud, "category"),
        merchants: leaders(purchasesInAud, "merchant"),
        purchases,
    });
};

/** Projects a stored wealth balance into the digest using exact net worth arithmetic. */
const snapshot = (
    row: Pick<
        typeof wealth_snapshotInStash.$inferSelect,
        | "date"
        | "assets"
        | "super"
        | "liabilities"
        | "incomplete"
        | "excluded_currencies"
    > | null,
): Digest["closing"] =>
    row
        ? {
              date: row.date,
              value: fromDecimalUnits(
                  decimalUnits(row.assets, 16) +
                      decimalUnits(row.super, 16) -
                      decimalUnits(row.liabilities, 16),
                  16,
              ),
              assets: Number(row.assets),
              liabilities: Number(row.liabilities),
              super: Number(row.super),
              incomplete: row.incomplete,
              excludedCurrencies: row.excluded_currencies,
          }
        : null;

/** Ranks the largest groups by exact amount, with names breaking ties. */
const leaders = (
    rows: Spend[],
    field: "merchant" | "category",
): Digest["categories"] => {
    // Group fixed decimal units so repeated additions do not change the ranking
    const groups = new Map<string, bigint>();
    for (const row of rows)
        groups.set(
            row[field],
            (groups.get(row[field]) ?? 0n) + decimalUnits(row.amount ?? 0, 4),
        );

    return [...groups]
        .sort((a, b) =>
            a[1] === b[1]
                ? a[0].localeCompare(b[0], "en-US")
                : a[1] > b[1]
                  ? -1
                  : 1,
        )
        .slice(0, DIGEST_LEADER_COUNT)
        .map(([name, amount]) => ({
            name,
            amount: fromDecimalUnits(amount, 4),
        }));
};
