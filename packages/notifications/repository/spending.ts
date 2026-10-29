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
export interface Spend {
    day: string;
    amount: number | null;
    currency: string;
    merchant: string;
    category: string;
    observedAt: string;
}
export const addDays = (date: string, days: number) =>
    new Date(Date.parse(`${date}T12:00:00Z`) + days * 86400000)
        .toISOString()
        .slice(0, 10);
/** Cached ledger classification: manual override, earliest matching rule, then bank category. */
export async function spending(
    user: string,
    from: string,
    to: string,
    signal?: AbortSignal,
): Promise<Spend[]> {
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
        redbark_category: {
            name: string | null;
            deleted_at: string | null;
        } | null;
        merchant: Pick<
            typeof merchantInStash.$inferSelect,
            "merchant_name" | "identity"
        > | null;
    };
    const [rows, rules] = await Promise.all([
        queryRows<SpendRow>(
            db,
            sql`
            select t.id,t.user_redbark_id,t.account_id,t.date,t.description,t.merchant_name,t.amount,t.currency,t.observed_at,
                case when c.id is null then null else json_build_object('name',c.name,'deleted_at',c.deleted_at) end as redbark_category,
                case when m.id is null then null else json_build_object('merchant_name',m.merchant_name,'identity',m.identity) end as merchant
            from stash.redbark_transaction t
            join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id
            join stash.user_redbark u on u.id=t.user_redbark_id
            left join stash.redbark_category c on c.user_redbark_id=t.user_redbark_id and c.id=t.category_id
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
    if (rows.length > 50000 || rules.length > 200)
        throw new DomainError(
            "Too many records for this view. Narrow the date range or archive old records",
            422,
        );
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
            /transfer/i.test(category ?? "")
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
}
export async function accountCount(user: string, signal?: AbortSignal) {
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
}
export const sumSpend = (rows: Spend[]) =>
    Number(
        rows.reduce((sum, row) => sum + decimalUnits(row.amount ?? 0, 4), 0n),
    ) / 10000;
export async function largePurchases(
    user: string,
    day: string,
    threshold: number,
    signal?: AbortSignal,
) {
    const rows = (await spending(user, day, day, signal)).filter(
        (r) =>
            r.currency === "AUD" && r.amount !== null && r.amount >= threshold,
    );

    return { count: rows.length, amount: sumSpend(rows) };
}
