import "server-only";
import { receiptDate } from "../income/matching";
import { DomainError } from "../query";
import { recordLink } from "../records/links";
import {
    inTransaction,
    type Transaction as SqlTransaction,
} from "../transaction";
import { applyRules } from "../transactions/classification";
import { readRuleConditions } from "../transactions/rule-conditions";
import type { Transaction, TransactionRule } from "../transactions/types";
import { transactionIdentityInput } from "./inputs";
import {
    compareBillTransactions,
    createBillMatcher,
    isBillCharge,
    isEligibleBillSeed,
    matchesBillConditions,
    transactionIdentity,
} from "./matcher";
import { billMatchingRuleSchema } from "./schemas";
import {
    type BillMatchingRule,
    type BillMatchingState,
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
    source_issue: string | null;
};
/** Management retains every owned rule, including rules whose source is no longer eligible. */
export async function readBillRulesInTransaction(
    sql: SqlTransaction,
    user: string,
) {
    const rows = await sql<
        StoredRule[]
    >`select r.*,coalesce(b.name,l.name,r.name) as source_name,
      case
        when (b.id is null and l.id is null) or b.deleted_at is not null or l.deleted_at is not null or b.direction<>'expense'
          then 'This expense is unavailable. Remove this rule to choose another expense.'
        when upper(coalesce(b.currency,l.currency))<>r.currency
          then 'This expense uses a different currency. Remove this rule and create it again in the current currency.'
        else null
      end as source_issue
      from public.budget_matching_rule r
      left join public.budget b on r.source_key='budget:'||b.id and b."user"=${user}
      left join public.liability l on r.source_key='liability:'||l.id and l."user"=${user}
      where r."user"=${user} order by r.id limit 201`;
    if (rows.length > 200)
        throw new DomainError("Reduce the number of bill matching rules", 422);
    return rows.map((row) => {
        const parsed = billMatchingRuleSchema.parse({
            ...row.conditions,
            id: row.id,
            sourceKey: row.source_key,
            name: row.name,
            enabled: row.enabled,
            currency: row.currency,
            seedTransactions: row.seed_transactions,
        });
        const separator = parsed.sourceKey.indexOf(":");
        const type =
            parsed.sourceKey.slice(0, separator) === "budget"
                ? "budget"
                : "liability";
        return {
            rule: {
                ...parsed,
                links: {
                    source:
                        row.source_issue === null
                            ? recordLink(
                                  type,
                                  parsed.sourceKey.slice(separator + 1),
                              )
                            : null,
                },
                seedTransactions: parsed.seedTransactions.map((seed) => ({
                    ...seed,
                    links: { account: recordLink("account", seed.accountId) },
                })),
            },
            name: row.source_name,
            issue: row.source_issue,
        };
    });
}
export async function readBillMatchingRules(
    user: string,
): Promise<BillMatchingState> {
    return inTransaction(async (sql) => {
        const sources = await readBillRulesInTransaction(sql, user);
        return {
            rules: sources.map((source) => source.rule),
            sourceIssues: Object.fromEntries(
                sources.flatMap((source) =>
                    source.issue ? [[source.rule.id, source.issue]] : [],
                ),
            ),
        };
    });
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
    account_logo: string | null;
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
const CHARGE_PAGE_SIZE = 500;
const shiftDay = (date: string, days: number) =>
    new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
type ChargeCursor = {
    date: string;
    connectionId: string;
    accountId: string;
    id: string;
};
type ChargeSelection =
    | { identities: TransactionIdentity[] }
    | {
          from: string;
          to: string;
          rules: BillMatchingRule[];
          after?: ChargeCursor;
      };

async function readClassifiers(
    sql: SqlTransaction,
    user: string,
): Promise<TransactionRule[]> {
    const rules = await sql<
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
    >`select id,name,pattern,conditions,category,direction,is_transfer,enabled from public.transaction_rule where "user"=${user} order by created_at,id limit 201`;
    if (rules.length > 200)
        throw new DomainError(
            "Too many transaction rules to evaluate bill matches safely",
            422,
        );
    return rules.map((r) => ({
        id: r.id,
        name: r.name,
        pattern: r.pattern,
        conditions: readRuleConditions(r.conditions, r.pattern),
        category: r.category,
        direction: r.direction,
        isTransfer: r.is_transfer,
        enabled: r.enabled,
    }));
}
/** Coarse SQL predicates cannot exclude a true match; text normalisation remains in the shared matcher. */
function candidatePredicate(sql: SqlTransaction, rules: BillMatchingRule[]) {
    const clauses = rules.map((rule) => {
        const digits = currencies.has(rule.currency)
            ? new Intl.NumberFormat("en", {
                  style: "currency",
                  currency: rule.currency,
              }).resolvedOptions().maximumFractionDigits
            : undefined;
        const factor = 10 ** (digits ?? 2);
        const seeds = rule.seedTransactions.map(transactionIdentityInput);
        return sql`((upper(t.currency)=${rule.currency} ${rule.merchantId && !rule.merchantName && !rule.merchantNames?.length ? sql`and t.merchant_id::text=${rule.merchantId}` : sql``} ${rule.amount !== null ? sql`and -t.amount between ${Math.floor((rule.amount - rule.amountTolerance) * factor - 1e-6)} and ${Math.ceil((rule.amount + rule.amountTolerance) * factor + 1e-6)}` : sql``}) or (t.user_redbark_id::text,t.account_id,t.id) in (select value->>'connectionId',value->>'accountId',value->>'transactionId' from jsonb_array_elements(${sql.json(seeds)}::jsonb)))`;
    });
    return clauses.reduce(
        (left, right) => sql`${left} or ${right}`,
        sql`false`,
    );
}
async function readChargePage(
    sql: SqlTransaction,
    user: string,
    selection: ChargeSelection,
) {
    const after = "after" in selection ? selection.after : undefined;
    const predicate =
        "identities" in selection
            ? sql`(t.user_redbark_id::text,t.account_id,t.id) in (select value->>'connectionId',value->>'accountId',value->>'transactionId' from jsonb_array_elements(${sql.json(selection.identities.map(transactionIdentityInput))}::jsonb))`
            : sql`t.date>=${shiftDay(selection.from, -2)} and t.date<${shiftDay(selection.to, 2)} and (${candidatePredicate(sql, selection.rules)})`;
    return sql<
        ChargeRow[]
    >`select t.id,t.user_redbark_id,t.account_id,t.date,t.description,coalesce(nullif(m.identity->>'brand',''),t.merchant_name) as merchant_name,t.merchant_id,t.amount,t.currency,t.status,coalesce(a.nickname,a.name,'Account') as account_name,a.institution_logo as account_logo,coalesce(n.category,c.name,'Uncategorised') as category,coalesce(n.note,'') as note,n.transaction_id is not null as manual,coalesce(n.is_transfer,c.name ilike '%transfer%',false) as is_transfer from public.redbark_transaction t join public.user_redbark u on u.id=t.user_redbark_id and u."user"=${user} join public.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id and a."user"=${user} and a.deleted_at is null left join public.transaction_annotation n on n."user"=${user} and n.user_redbark_id=t.user_redbark_id and n.account_id=t.account_id and n.transaction_id=t.id left join public.redbark_category c on c.user_redbark_id=t.user_redbark_id and c.id=t.category_id and c.deleted_at is null left join public.merchant m on m.id=t.merchant_id where t.deleted_at is null and t.amount<0 and lower(t.status) in ('posted','booked') and ${predicate} ${after ? sql`and (t.date,t.user_redbark_id,t.account_id,t.id)>(${after.date},${after.connectionId},${after.accountId},${after.id})` : sql``} order by t.date,t.user_redbark_id,t.account_id,t.id limit ${CHARGE_PAGE_SIZE}`;
}
function shapeCharge(
    row: ChargeRow,
    classifiers: TransactionRule[],
): Transaction {
    return applyRules(
        {
            id: row.id,
            connectionId: row.user_redbark_id,
            accountId: row.account_id,
            links: { account: recordLink("account", row.account_id) },
            accountName: row.account_name,
            accountLogo: row.account_logo,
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
    );
}
/** Explicit identities are bounded by the command schema, and always reread through ownership joins. */
export async function readBillCharges(
    sql: SqlTransaction,
    user: string,
    selection: { identities: TransactionIdentity[] },
) {
    const classifiers = await readClassifiers(sql, user);
    const identities = [
        ...new Map(
            selection.identities.map((i) => [billTransactionKey(i), i]),
        ).values(),
    ];
    const rows: Transaction[] = [];
    for (
        let offset = 0;
        offset < identities.length;
        offset += CHARGE_PAGE_SIZE
    ) {
        const page = await readChargePage(sql, user, {
            identities: identities.slice(offset, offset + CHARGE_PAGE_SIZE),
        });
        rows.push(...page.map((row) => shapeCharge(row, classifiers)));
    }
    return rows;
}
/** Keyset pages plus a small calendar reorder window preserve intervals across mixed timestamp formats. */
export async function streamBillCharges(
    sql: SqlTransaction,
    user: string,
    selection: { from: string; to: string; rules: BillMatchingRule[] },
    consume: (row: Transaction) => void,
) {
    const classifiers = await readClassifiers(sql, user);
    const explicitRules = new Map<string, BillMatchingRule[]>();
    for (const rule of selection.rules)
        for (const seed of rule.seedTransactions) {
            const key = billTransactionKey(seed);
            explicitRules.set(key, [...(explicitRules.get(key) ?? []), rule]);
        }
    let after: ChargeCursor | undefined;
    let pending: Transaction[] = [];
    function flush(before?: string) {
        pending.sort(compareBillTransactions);
        const retained: Transaction[] = [];
        for (const row of pending) {
            if (before && row.date && row.date >= before) retained.push(row);
            else consume(row);
        }
        pending = retained;
    }
    while (true) {
        const page = await readChargePage(sql, user, { ...selection, after });
        for (const raw of page) {
            const row = shapeCharge(raw, classifiers);
            if (
                row.date &&
                row.date >= selection.from &&
                row.date < selection.to &&
                (selection.rules.some((rule) =>
                    matchesBillConditions(rule, row),
                ) ||
                    explicitRules
                        .get(billTransactionKey(transactionIdentity(row)))
                        ?.some((rule) => isEligibleBillSeed(rule, row)))
            )
                pending.push(row);
        }
        if (page.length < CHARGE_PAGE_SIZE) {
            flush();
            return;
        }
        const last = page[page.length - 1];
        if (!last.date) {
            flush();
            return;
        }
        after = {
            date: last.date,
            connectionId: last.user_redbark_id,
            accountId: last.account_id,
            id: last.id,
        };
        const rawDay = receiptDate(last.date.slice(0, 10));
        // Valid offset timestamps can map to a neighbouring Perth day. Retain only that boundary.
        if (rawDay) flush(shiftDay(rawDay, -2));
    }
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
    const sources = (await readBillRulesInTransaction(sql, user)).filter(
        (source) => source.issue === null,
    );
    const rules = sources.map((s) => s.rule).filter((r) => r.enabled);
    const links = new Map<string, BillMatchingRule>();
    const statuses = new Map<string, BillMatchingStatus>();
    const assignments = await readBudgetAttributions(sql, user, from, to);
    if (!rules.length && !assignments.size)
        return { links, statuses, sources, assignments };
    const identities = rules
        .filter((r) => r.intervalDays !== null)
        .flatMap((r) => r.seedTransactions);
    const seeds = identities.length
        ? await readBillCharges(sql, user, { identities })
        : [];
    // Starting with all original anchors preserves sequential interval matching across months.
    const earliest = [from, ...seeds.flatMap((s) => s.date ?? [])].sort()[0];
    const matcher = createBillMatcher(sources.map((source) => source.rule));
    for (const rule of rules)
        statuses.set(rule.sourceKey, {
            status: "not_paid",
            ruleId: rule.id,
            transactionCount: 0,
            amount: 0,
            lastPaidDate: null,
        });
    await streamBillCharges(sql, user, { from: earliest, to, rules }, (row) => {
        const key = billTransactionKey(transactionIdentity(row));
        const rule = matcher.match(row);
        // Keep the recurring cadence intact; the one-off choice only changes this payment's destination.
        if (assignments.has(key)) return;
        if (!rule || !row.date || row.date < from || row.date >= to) return;
        links.set(key, rule);
        const status = statuses.get(rule.sourceKey);
        if (!status) return;
        status.status = "paid";
        status.transactionCount++;
        status.amount =
            Math.round((status.amount + Math.abs(row.amount ?? 0)) * 100) / 100;
        status.lastPaidDate = row.date;
    });
    for (const { budgetId, transaction } of assignments.values()) {
        const sourceKey = `budget:${budgetId}`;
        const status = statuses.get(sourceKey) ?? {
            status: "not_paid",
            ruleId: null,
            transactionCount: 0,
            amount: 0,
            lastPaidDate: null,
        };
        status.status = "paid";
        status.transactionCount++;
        status.amount =
            Math.round(
                (status.amount + Math.abs(transaction.amount ?? 0)) * 100,
            ) / 100;
        if (
            transaction.date &&
            (!status.lastPaidDate || transaction.date > status.lastPaidDate)
        )
            status.lastPaidDate = transaction.date;
        statuses.set(sourceKey, status);
    }
    return { links, statuses, sources, assignments };
}

/** Explicit attribution wins over automatic matching, but still requires an owned, eligible expense. */
async function readBudgetAttributions(
    sql: SqlTransaction,
    user: string,
    from: string,
    to: string,
) {
    const rows = await sql<
        {
            connectionId: string;
            accountId: string;
            transactionId: string;
            budgetId: string;
            name: string;
        }[]
    >`
        select n.user_redbark_id as "connectionId",n.account_id as "accountId",n.transaction_id as "transactionId",b.id as "budgetId",b.name
        from public.transaction_annotation n
        join public.budget b on b.id=n.budget_id and b."user"=${user} and b.deleted_at is null and b.direction='expense'
        join public.redbark_transaction t on t.user_redbark_id=n.user_redbark_id and t.account_id=n.account_id and t.id=n.transaction_id and t.deleted_at is null and upper(t.currency)=upper(b.currency)
        where n."user"=${user} and t.date>=${shiftDay(from, -2)} and t.date<${shiftDay(to, 2)}
        order by n.user_redbark_id,n.account_id,n.transaction_id limit 10001`;
    if (rows.length > 10000)
        throw new DomainError(
            "Choose a shorter date range to load attributed payments",
            422,
        );
    const byTransaction = new Map(
        rows.map((row) => [billTransactionKey(row), row]),
    );
    const charges = rows.length
        ? await readBillCharges(sql, user, { identities: rows })
        : [];
    return new Map(
        charges.flatMap((transaction) => {
            const key = billTransactionKey(transactionIdentity(transaction));
            const assignment = byTransaction.get(key);
            return assignment &&
                isBillCharge(transaction) &&
                transaction.date &&
                transaction.date >= from &&
                transaction.date < to
                ? [
                      [
                          key,
                          {
                              budgetId: assignment.budgetId,
                              name: assignment.name,
                              transaction,
                          },
                      ] as const,
                  ]
                : [];
        }),
    );
}
