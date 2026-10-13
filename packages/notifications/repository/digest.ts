import "server-only";
import { decimalUnits, fromDecimalUnits } from "@repo/database/decimal";
import { queryData, queryTimeout } from "@repo/database/query";
import { createSupabaseServiceClient } from "@repo/database/server";
import type { Tables } from "@repo/database/types/supabase";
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

/** Group exact amounts before shaping the three most useful entries for the email. */
function leaders(rows: Spend[], field: "merchant" | "category") {
    const groups = new Map<string, bigint>();
    for (const r of rows)
        groups.set(
            r[field],
            (groups.get(r[field]) ?? 0n) + decimalUnits(r.amount ?? 0, 4),
        );
    return [...groups]
        .sort((a, b) =>
            a[1] === b[1]
                ? a[0].localeCompare(b[0], "en-US")
                : a[1] > b[1]
                  ? -1
                  : 1,
        )
        .slice(0, 3)
        .map(([name, amount]) => ({
            name,
            amount: fromDecimalUnits(amount, 4),
        }));
}
function snapshot(
    row: Pick<
        Tables<"wealth_snapshot">,
        | "date"
        | "assets"
        | "super"
        | "liabilities"
        | "incomplete"
        | "excluded_currencies"
    > | null,
) {
    return row
        ? {
              date: row.date,
              value: fromDecimalUnits(
                  decimalUnits(row.assets, 16) +
                      decimalUnits(row.super, 16) -
                      decimalUnits(row.liabilities, 16),
                  16,
              ),
              assets: row.assets,
              liabilities: row.liabilities,
              super: row.super,
              incomplete: row.incomplete,
              excludedCurrencies: row.excluded_currencies,
          }
        : null;
}
export async function buildDigest(
    user: string,
    month: string,
    signal?: AbortSignal,
): Promise<Digest> {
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
    const db = await createSupabaseServiceClient();
    const [rows, accounts, opening, closing] = await Promise.all([
        spending(user, priorMonth(month), end, signal),
        accountCount(user, signal),
        db
            .from("wealth_snapshot")
            .select(
                "date,assets,super,liabilities,incomplete,excluded_currencies",
            )
            .eq("user", user)
            .eq("currency", "AUD")
            .eq("date", addDays(month, -1))
            .order("created_at", { ascending: false })
            .limit(1)
            .abortSignal(queryTimeout(signal))
            .maybeSingle()
            .then(queryData),
        db
            .from("wealth_snapshot")
            .select(
                "date,assets,super,liabilities,incomplete,excluded_currencies",
            )
            .eq("user", user)
            .eq("currency", "AUD")
            .gte("date", month)
            .lte("date", end)
            .order("date", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(1)
            .abortSignal(queryTimeout(signal))
            .maybeSingle()
            .then(queryData),
    ]);
    const current = rows.filter((r) => r.day >= month),
        aud = current.filter((r) => r.currency === "AUD" && r.amount !== null);
    const purchases = [...aud]
        .sort(
            (a, b) =>
                (b.amount ?? 0) - (a.amount ?? 0) ||
                a.day.localeCompare(b.day) ||
                a.merchant.localeCompare(b.merchant, "en-US"),
        )
        .slice(0, 3)
        .map((r) => ({ name: r.merchant, amount: r.amount ?? 0, date: r.day }));
    return digestSchema.parse({
        month,
        end,
        currency: "AUD",
        spend: sumSpend(aud),
        previousSpend: sumSpend(
            rows.filter(
                (r) =>
                    r.day < month && r.currency === "AUD" && r.amount !== null,
            ),
        ),
        count: aud.length,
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
        categories: leaders(aud, "category"),
        merchants: leaders(aud, "merchant"),
        purchases,
    });
}
