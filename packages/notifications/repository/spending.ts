import "server-only";
import { decimalUnits } from "@repo/database/decimal";
import { receiptDate } from "@repo/database/income/matching";
import { assignmentsByIds } from "@repo/database/income/receipts";
import { merchantDetails } from "@repo/database/merchants/identity";
import { fromMinorUnits } from "@repo/database/money";
import { collectRows, queryData, queryTimeout } from "@repo/database/query";
import { createSupabaseServiceClient } from "@repo/database/server";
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
    const db = await createSupabaseServiceClient();
    const [rows, rules] = await Promise.all([
        collectRows(
            (start, end) =>
                db
                    .from("redbark_transaction")
                    .select(
                        "id,user_redbark_id,account_id,date,description,merchant_name,amount,currency,observed_at,redbark_account!redbark_transaction_user_redbark_id_account_id_fkey!inner(user,deleted_at),user_redbark!inner(user),redbark_category(name,deleted_at),merchant(merchant_name,identity)",
                    )
                    .eq("redbark_account.user", user)
                    .eq("user_redbark.user", user)
                    .is("redbark_account.deleted_at", null)
                    .is("deleted_at", null)
                    .eq("status", "posted")
                    .lt("amount", 0)
                    .gte("date", addDays(from, -1))
                    .lt("date", addDays(to, 2))
                    .order("date")
                    .order("user_redbark_id")
                    .order("account_id")
                    .order("id")
                    .range(start, end)
                    .abortSignal(queryTimeout(signal)),
            50000,
        ),
        collectRows(
            (start, end) =>
                db
                    .from("transaction_rule")
                    .select(
                        "id,pattern,conditions,category,is_transfer,created_at",
                    )
                    .eq("user", user)
                    .eq("enabled", true)
                    .in("direction", ["any", "expense"])
                    .order("created_at")
                    .order("id")
                    .range(start, end)
                    .abortSignal(queryTimeout(signal)),
            200,
        ),
    ]);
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
        const minor = fromMinorUnits(r.amount, r.currency);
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
    const db = await createSupabaseServiceClient();
    const result = await db
        .from("redbark_account")
        .select("id,user_redbark!redbark_account_owner_fkey!inner(user)", {
            count: "exact",
            head: true,
        })
        .eq("user", user)
        .eq("user_redbark.user", user)
        .is("deleted_at", null)
        .abortSignal(queryTimeout(signal));
    queryData(result);
    return result.count ?? 0;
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
