import "server-only";

import { decimalUnits } from "@repo/database/decimal";
import { getDatabase } from "@repo/database/drizzle/client";
import { queryOne, queryRows, sql } from "@repo/database/drizzle/query";
import type {
    merchantInStash,
    redbark_transactionInStash,
    transaction_ruleInStash,
} from "@repo/database/drizzle/schema";
import { receiptDate } from "@repo/database/income/matching";
import { assignmentsByIds } from "@repo/database/income/receipts";
import { merchantDetails } from "@repo/database/merchants/identity";
import { fromMinorUnits } from "@repo/database/money";
import { DomainError } from "@repo/database/query";
import {
    matchesRuleConditions,
    readRuleConditions,
} from "@repo/database/transactions/rule-conditions";

const MILLISECONDS_PER_DAY = 86_400_000;

const MAX_LEDGER_ROWS = 50_000;

const MAX_TRANSACTION_RULES = 200;

export interface Spend {
    day: string;
    amount: number | null;
    currency: string;
    merchant: string;
    category: string;
    observedAt: string;
}

/** Shifts a date in UTC so local daylight-saving transitions do not affect the result. */
export const addDays = (date: string, days: number): string =>
    new Date(Date.parse(`${date}T12:00:00Z`) + days * MILLISECONDS_PER_DAY)
        .toISOString()
        .slice(0, 10);

/**
 * Reads posted expenses from the cached bank ledger over an inclusive date range.
 *
 * @param user - The ledger owner.
 * @param from - The first reporting date.
 * @param to - The last reporting date.
 * @param signal - Optional cancellation for database reads.
 *
 * @returns Expenses classified by manual override, then the oldest applicable rule, then bank category.
 *
 * @throws {DomainError} If the number of ledger rows or rules exceeds the reporting limits.
 */
export const spending = async (
    user: string,
    from: string,
    to: string,
    signal?: AbortSignal,
): Promise<Spend[]> => {
    const db = getDatabase();
    type SpendRow = Pick<
        typeof redbark_transactionInStash.$inferSelect,
        | "id"
        | "user_redbark_id"
        | "account_id"
        | "date"
        | "description"
        | "merchant_name"
        | "amount"
        | "currency"
        | "observed_at"
    > & {
        source_transfer: boolean | null;
        redbark_category: {
            name: string | null;
            deleted_at: string | null;
        } | null;
        merchant: Pick<
            typeof merchantInStash.$inferSelect,
            "merchant_name" | "identity"
        > | null;
    };

    // Read neighboring UTC dates, then narrow each entry to the requested reporting dates
    const [rows, rules] = await Promise.all([
        queryRows<SpendRow>(
            db,
            sql`
            select t.id,t.user_redbark_id,t.account_id,t.date,t.description,t.merchant_name,t.amount,t.currency,t.observed_at,
                case when c.id is null then null else json_build_object('name',local.name,'deleted_at',c.deleted_at) end as redbark_category,
                c.deleted_at is null and c.name ilike '%transfer%' as source_transfer,
                case when m.id is null then null else json_build_object('merchant_name',m.merchant_name,'identity',m.identity) end as merchant
            from stash.redbark_transaction t
            join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id
            join stash.user_redbark u on u.id=t.user_redbark_id
            left join stash.redbark_category c on c.user_redbark_id=t.user_redbark_id and c.id=t.category_id
            left join stash.category local on local.id=c.stash_category_id and local."user"=u."user" and local.parent_id is not null
            left join stash.merchant m on m.id=t.merchant_id
            where a."user"=${user} and u."user"=${user} and a.deleted_at is null and t.deleted_at is null
                and t.status='posted' and t.amount<0 and t.date>=${addDays(from, -1)} and t.date<${addDays(to, 2)}
            order by t.date,t.user_redbark_id,t.account_id,t.id limit 50001`,
            signal,
        ),
        queryRows<
            Pick<
                typeof transaction_ruleInStash.$inferSelect,
                | "id"
                | "pattern"
                | "conditions"
                | "category"
                | "is_transfer"
                | "created_at"
            >
        >(
            db,
            sql`
            select id,pattern,conditions,category,is_transfer,created_at from stash.transaction_rule
            where "user"=${user} and enabled=true and direction in ('any','expense') order by created_at,id limit 201`,
            signal,
        ),
    ]);

    if (rows.length > MAX_LEDGER_ROWS || rules.length > MAX_TRANSACTION_RULES)
        throw new DomainError(
            "Too many records for this view. Narrow the date range or archive old records",
            422,
        );

    // Use the complete ledger identity so overrides stay with their original account
    const annotations = await assignmentsByIds(
        db,
        user,
        "transaction_annotation",
        rows.map((r) => r.id),
        signal,
    );
    const notes = new Map(
        annotations.map((n) => [
            JSON.stringify([n.user_redbark_id, n.account_id, n.transaction_id]),
            n,
        ]),
    );
    const matchableRules = rules.map((rule) => ({
        ...rule,
        conditions:
            rule.conditions == null
                ? undefined
                : readRuleConditions(rule.conditions, rule.pattern),
    }));

    return rows.flatMap((r) => {
        const day = receiptDate(r.date);
        if (!day || day < from || day > to) return [];

        // Resolve per-entry overrides, matching rules and the active bank category in order
        const text =
            `${r.merchant?.merchant_name ?? r.merchant_name ?? ""} ${r.description ?? ""}`.toLowerCase();
        const rule = matchableRules.find((rule) =>
            matchesRuleConditions(text, rule),
        );
        const note = notes.get(
            JSON.stringify([r.user_redbark_id, r.account_id, r.id]),
        );
        const category = r.redbark_category?.deleted_at
            ? null
            : r.redbark_category?.name;
        if (
            note?.is_transfer ??
            rule?.is_transfer ??
            r.source_transfer ??
            false
        )
            return [];

        const minor = fromMinorUnits(
            r.amount === null ? null : Number(r.amount),
            r.currency,
        );

        return [
            {
                day,
                amount: minor === null ? null : -minor,
                currency: (r.currency ?? "UNKNOWN").toUpperCase(),
                merchant: (
                    merchantDetails(r.merchant?.identity)?.brand ||
                    r.merchant?.merchant_name ||
                    r.merchant_name ||
                    r.description ||
                    "Unknown merchant"
                ).slice(0, 160),
                category: (
                    note?.category ??
                    rule?.category ??
                    category ??
                    "Uncategorised"
                ).slice(0, 100),
                observedAt: r.observed_at,
            },
        ];
    });
};

/** Counts active bank accounts owned by the user across their connections. */
export const accountCount = async (
    user: string,
    signal?: AbortSignal,
): Promise<number> => {
    const db = getDatabase();
    const result = await queryOne<{ count: number | string }>(
        db,
        sql`
        select count(*) as count from stash.redbark_account a
        join stash.user_redbark u on u.id=a.user_redbark_id
        where a."user"=${user} and u."user"=${user} and a.deleted_at is null`,
        signal,
    );

    return Number(result?.count ?? 0);
};

/** Sums readable expense values in fixed decimal units before converting the total. */
export const sumSpend = (rows: Spend[]): number =>
    Number(
        rows.reduce((sum, row) => sum + decimalUnits(row.amount ?? 0, 4), 0n),
    ) / 10000;

type LargePurchaseSummary = { count: number; amount: number };

/** Summarizes readable AUD expenses at or above the owner's configured threshold. */
export const largePurchases = async (
    user: string,
    day: string,
    threshold: number,
    signal?: AbortSignal,
): Promise<LargePurchaseSummary> => {
    const rows = (await spending(user, day, day, signal)).filter(
        (r) =>
            r.currency === "AUD" && r.amount !== null && r.amount >= threshold,
    );

    return { count: rows.length, amount: sumSpend(rows) };
};
