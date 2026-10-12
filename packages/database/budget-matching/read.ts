import "server-only";
import { receiptDate } from "../income/matching";
import { DomainError } from "../query";
import {
    inTransaction,
    type Transaction as SqlTransaction,
} from "../transaction";
import { applyRules } from "../transactions/classification";
import { readRuleConditions } from "../transactions/rule-conditions";
import type { Transaction, TransactionRule } from "../transactions/types";
import { matchBillTransactions, transactionIdentity } from "./matcher";
import { billMatchingRuleSchema } from "./schemas";
import {
    type BillMatchingRule,
    type BillMatchingStatus,
    billTransactionKey,
    type TransactionIdentity,
} from "./types";

type StoredRule = {
    id: string;
    source_key: string;
    name: string;
    enabled: boolean;
    currency: string;
    conditions: Record<string, unknown>;
    seed_transactions: unknown;
    source_name: string;
};
/** Deleted, foreign and income sources never participate in matching. */
export async function readBillRulesInTransaction(
    sql: SqlTransaction,
    user: string,
) {
    const rows = await sql<
        StoredRule[]
    >`select r.*,coalesce(b.name,l.name,r.name) as source_name from public.budget_matching_rule r left join public.budget b on r.source_key='budget:'||b.id and b."user"=${user} and b.deleted_at is null and b.direction='expense' and upper(b.currency)=r.currency left join public.liability l on r.source_key='liability:'||l.id and l."user"=${user} and l.deleted_at is null and upper(l.currency)=r.currency where r."user"=${user} and (b.id is not null or l.id is not null) order by r.id limit 201`;
    if (rows.length > 200)
        throw new DomainError("Reduce the number of bill matching rules", 422);
    return rows.map((row) => ({
        rule: billMatchingRuleSchema.parse({
            ...row.conditions,
            id: row.id,
            sourceKey: row.source_key,
            name: row.name,
            enabled: row.enabled,
            currency: row.currency,
            seedTransactions: row.seed_transactions,
        }),
        name: row.source_name,
    }));
}
export async function readBillMatchingRules(user: string) {
    return inTransaction(async (sql) => ({
        rules: (await readBillRulesInTransaction(sql, user)).map((r) => r.rule),
    }));
}

type ChargeRow = {
    id: string;
    user_redbark_id: string;
    account_id: string;
    date: string | null;
    description: string | null;
    merchant_name: string | null;
    merchant_id: string | null;
    amount: number | string | null;
    currency: string | null;
    status: string | null;
    account_name: string;
    category: string;
    note: string;
    manual: boolean;
    is_transfer: boolean;
};
const currencies = new Set(Intl.supportedValuesOf("currency"));
function majorUnits(amount: number | string | null, currency: string | null) {
    const value = amount === null ? null : Number(amount),
        code = currency?.toUpperCase();
    if (
        value === null ||
        !Number.isSafeInteger(value) ||
        !code ||
        !currencies.has(code)
    )
        return null;
    return (
        value /
        10 **
            (new Intl.NumberFormat("en", {
                style: "currency",
                currency: code,
            }).resolvedOptions().maximumFractionDigits ?? 2)
    );
}
/** Reuses transaction classification so manual/rule transfer exclusions remain authoritative. */
export async function readBillCharges(
    sql: SqlTransaction,
    user: string,
    selection:
        | { identities: TransactionIdentity[] }
        | { from: string; to: string },
) {
    const shiftDay = (date: string, days: number) =>
        new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
    const predicate =
        "identities" in selection
            ? sql`(t.user_redbark_id::text,t.account_id,t.id) in (select value->>'connectionId',value->>'accountId',value->>'transactionId' from jsonb_array_elements(${sql.json(selection.identities.map((i) => ({ ...i })))}::jsonb))`
            : sql`t.date>=${shiftDay(selection.from, -1)} and t.date<${shiftDay(selection.to, 1)}`;
    const [rows, rules] = await Promise.all([
        sql<
            ChargeRow[]
        >`select t.id,t.user_redbark_id,t.account_id,t.date,t.description,coalesce(nullif(m.identity->>'brand',''),t.merchant_name) as merchant_name,t.merchant_id,t.amount,t.currency,t.status,coalesce(a.name,'Account') as account_name,coalesce(n.category,c.name,'Uncategorised') as category,coalesce(n.note,'') as note,n.transaction_id is not null as manual,coalesce(n.is_transfer,c.name ilike '%transfer%',false) as is_transfer from public.redbark_transaction t join public.user_redbark u on u.id=t.user_redbark_id and u."user"=${user} join public.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id and a."user"=${user} and a.deleted_at is null left join public.transaction_annotation n on n."user"=${user} and n.user_redbark_id=t.user_redbark_id and n.account_id=t.account_id and n.transaction_id=t.id left join public.redbark_category c on c.user_redbark_id=t.user_redbark_id and c.id=t.category_id and c.deleted_at is null left join public.merchant m on m.id=t.merchant_id where t.deleted_at is null and t.amount<0 and lower(t.status) in ('posted','booked') and ${predicate} order by t.date,t.user_redbark_id,t.account_id,t.id limit 10001`,
        sql<
            {
                id: string;
                name: string;
                pattern: string;
                conditions: unknown;
                category: string;
                direction: TransactionRule["direction"];
                is_transfer: boolean;
                enabled: boolean;
            }[]
        >`select id,name,pattern,conditions,category,direction,is_transfer,enabled from public.transaction_rule where "user"=${user} order by created_at,id limit 201`,
    ]);
    if (rows.length > 10000 || rules.length > 200)
        throw new DomainError(
            "Too many records to evaluate bill matches safely",
            422,
        );
    const classifiers: TransactionRule[] = rules.map((r) => ({
        id: r.id,
        name: r.name,
        pattern: r.pattern,
        conditions: readRuleConditions(r.conditions, r.pattern),
        category: r.category,
        direction: r.direction,
        isTransfer: r.is_transfer,
        enabled: r.enabled,
    }));
    return rows
        .filter((row) => {
            if ("identities" in selection) return true;
            const date = receiptDate(row.date);
            return (
                date !== null && date >= selection.from && date < selection.to
            );
        })
        .map(
            (row): Transaction =>
                applyRules(
                    {
                        id: row.id,
                        connectionId: row.user_redbark_id,
                        accountId: row.account_id,
                        accountName: row.account_name,
                        date: receiptDate(row.date),
                        description: row.description ?? "",
                        merchant: row.merchant_name ?? "",
                        merchantId: row.merchant_id,
                        amount: majorUnits(row.amount, row.currency),
                        currency: row.currency?.toUpperCase() ?? "XXX",
                        status: row.status ?? "unknown",
                        category: row.category,
                        categoryColour: null,
                        categoryIcon: null,
                        note: row.note,
                        isTransfer: row.is_transfer,
                        categorisedBy: row.manual ? "you" : "bank",
                    },
                    classifiers,
                ),
        );
}
/** Read-time projection automatically includes later imports without mutating provider records. */
export async function readBillMatchingProjection(
    user: string,
    from: string,
    to: string,
) {
    return inTransaction(
        (sql) => readBillMatchingProjectionInTransaction(sql, user, from, to),
        "repeatable read",
    );
}
export async function readBillMatchingProjectionInTransaction(
    sql: SqlTransaction,
    user: string,
    from: string,
    to: string,
) {
    const sources = await readBillRulesInTransaction(sql, user);
    const rules = sources.map((s) => s.rule).filter((r) => r.enabled);
    const links = new Map<string, BillMatchingRule>();
    const statuses = new Map<string, BillMatchingStatus>();
    if (!rules.length) return { links, statuses, sources };
    const identities = rules
        .filter((r) => r.intervalDays !== null)
        .flatMap((r) => r.seedTransactions);
    const seeds = identities.length
        ? await readBillCharges(sql, user, { identities })
        : [];
    // Starting with all original anchors preserves sequential interval matching across months.
    const earliest = [from, ...seeds.flatMap((s) => s.date ?? [])].sort()[0];
    const charges = await readBillCharges(sql, user, { from: earliest, to });
    const matched = matchBillTransactions(rules, charges);
    for (const rule of rules)
        statuses.set(rule.sourceKey, {
            status: "not_paid",
            ruleId: rule.id,
            transactionCount: 0,
            amount: 0,
            lastPaidDate: null,
        });
    for (const row of charges) {
        const key = billTransactionKey(transactionIdentity(row)),
            rule = matched.get(key);
        if (!rule || !row.date || row.date < from || row.date >= to) continue;
        links.set(key, rule);
        const status = statuses.get(rule.sourceKey);
        if (!status) continue;
        status.status = "paid";
        status.transactionCount++;
        status.amount =
            Math.round((status.amount + Math.abs(row.amount ?? 0)) * 100) / 100;
        status.lastPaidDate = row.date;
    }
    return { links, statuses, sources };
}
