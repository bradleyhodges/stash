import "server-only";

import { recordLink } from "@repo/shared/records/links";
import type {
    Transaction,
    TransactionRule,
} from "@repo/shared/transactions/types";
import { getDatabase } from "../drizzle/client";
import { queryDtoPage, sql } from "../drizzle/query";
import {
    type ReceiptCandidate,
    receiptDate,
    sourceKey,
} from "../income/matching";
import { assignmentsByIds, classifyIncomeCandidates } from "../income/receipts";
import { readReportingCurrency } from "../instance-config/currency";
import { fromMinorUnits } from "../money";
import { collectRows, queryTimeout } from "../query";
import type { Tables } from "../types/supabase";
import { accountDisplayName } from "../wealth/account-name";
import {
    addFlowDays,
    aggregateCashFlow,
    type CashFlow,
    type CashFlowFilters,
    cashFlowFilters,
    type FlowEntry,
} from "./cash-flow";
import { applyRules } from "./classification";
import {
    filterDay,
    matchesTransactionCategory,
    matchesTransactionDate,
    selectedAccounts,
} from "./filters";
import { readRuleConditions } from "./rule-conditions";
import { transactionSearch } from "./search";

/**
 * Builds cash flow from the caller's cached, posted bank transactions.
 *
 * @param user - The owner of both the bank connections and accounts.
 * @param filters - The selected reporting period and transaction filters.
 * @param signal - Optional cancellation for reads and classification.
 *
 * @returns The cash-flow series, grouped amounts and coverage details.
 */
export const readCashFlow = async (
    user: string,
    filters: CashFlowFilters,
    signal?: AbortSignal,
): Promise<CashFlow> => {
    const q = cashFlowFilters.parse(filters);
    const db = getDatabase();
    const currency = await readReportingCurrency(db, signal);
    type FlowRow = Pick<
        Tables<"redbark_transaction">,
        | "id"
        | "user_redbark_id"
        | "account_id"
        | "date"
        | "description"
        | "merchant_name"
        | "merchant_id"
        | "amount"
        | "currency"
        | "status"
        | "observed_at"
    > & {
        redbark_account: Pick<Tables<"redbark_account">, "name" | "nickname">;
        source_transfer: boolean | null;
        redbark_category: Pick<
            Tables<"redbark_category">,
            "name" | "deleted_at"
        > | null;
        merchant: Pick<Tables<"merchant">, "merchant_name" | "identity"> | null;
    };
    const accounts = selectedAccounts(q);
    const pattern = q.search ? transactionSearch(q.search).pattern : null;

    // Fetch neighboring calendar dates and the owner's rules for exact filtering after the read
    const [rows, rules] = await Promise.all([
        collectRows((from, to) =>
            queryDtoPage<FlowRow>(
                db,
                sql`
            select t.id,t.user_redbark_id,t.account_id,t.date,t.description,t.merchant_name,t.merchant_id,t.amount,t.currency,t.status,t.observed_at,
                json_build_object('name',a.name,'nickname',a.nickname) as redbark_account,
                case when c.id is null then null else json_build_object('name',coalesce(local.name,c.name),'deleted_at',c.deleted_at) end as redbark_category,
                c.deleted_at is null and c.name ilike '%transfer%' as source_transfer,
                case when m.id is null then null else json_build_object('merchant_name',m.merchant_name,'identity',m.identity) end as merchant
            from stash.redbark_transaction t
            join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id
            join stash.user_redbark u on u.id=t.user_redbark_id
            left join stash.redbark_category c on c.user_redbark_id=t.user_redbark_id and c.id=t.category_id
            left join stash.category local on local.id=c.stash_category_id and local."user"=u."user" and local.parent_id is not null
            left join stash.merchant m on m.id=t.merchant_id
            where a."user"=${user} and u."user"=${user} and a.deleted_at is null and t.deleted_at is null and t.status='posted'
                and t.date>=${addFlowDays(filterDay(q.from), -1)} and t.date<${addFlowDays(filterDay(q.to), 2)}
                ${
                    accounts.length
                        ? sql`and t.account_id in (${sql.join(
                              accounts.map((id) => sql`${id}`),
                              sql`,`,
                          )})`
                        : sql``
                }
                ${pattern ? sql`and (t.description ilike ${pattern} or t.merchant_name ilike ${pattern} or t.reference ilike ${pattern} or m.identity->>'brand' ilike ${pattern})` : sql``}
            order by t.date,t.user_redbark_id,t.account_id,t.id`,
                {
                    offset: from,
                    limit: to - from + 1,
                    signal: queryTimeout(signal),
                },
            ),
        ),
        collectRows(
            (from, to) =>
                queryDtoPage<
                    Pick<
                        Tables<"transaction_rule">,
                        | "id"
                        | "name"
                        | "pattern"
                        | "conditions"
                        | "category"
                        | "direction"
                        | "is_transfer"
                        | "enabled"
                    >
                >(
                    db,
                    sql`
            select id,name,pattern,conditions,category,direction,is_transfer,enabled from stash.transaction_rule
            where "user"=${user} order by created_at,id`,
                    {
                        offset: from,
                        limit: to - from + 1,
                        signal: queryTimeout(signal),
                    },
                ),
            200,
        ),
    ]);

    const inPeriod = rows.filter((row) => matchesTransactionDate(row.date, q));
    const annotations = await assignmentsByIds(
        db,
        user,
        "transaction_annotation",
        inPeriod.map((r) => r.id),
        signal,
    );
    const key = (connection: string, account: string, id: string): string =>
        JSON.stringify([connection, account, id]);
    const annotated = new Map(
        annotations.map((a) => [
            key(a.user_redbark_id, a.account_id, a.transaction_id),
            a,
        ]),
    );
    const mappedRules: TransactionRule[] = rules.map((r) => ({
        id: r.id,
        name: r.name,
        pattern: r.pattern,
        conditions:
            r.conditions == null
                ? undefined
                : readRuleConditions(r.conditions, r.pattern),
        category: r.category,
        direction: r.direction as TransactionRule["direction"],
        isTransfer: r.is_transfer,
        enabled: r.enabled,
    }));
    const coverage: CashFlow["coverage"] = {
        transfers: 0,
        ignored: 0,
        unavailable: 0,
        excludedCurrencies: [],
        excludedCurrencyCount: 0,
        latestObservation: null,
    };
    const entries: FlowEntry[] = [];
    const candidates: ReceiptCandidate[] = [];

    // Apply manual annotations and transaction rules before counting coverage exclusions
    for (const r of inPeriod) {
        signal?.throwIfAborted();
        if (
            r.observed_at &&
            (!coverage.latestObservation ||
                r.observed_at > coverage.latestObservation)
        )
            coverage.latestObservation = r.observed_at;
        const a = annotated.get(key(r.user_redbark_id, r.account_id, r.id));
        const bankCategory = !r.redbark_category?.deleted_at
            ? (r.redbark_category?.name ?? "Uncategorised")
            : "Uncategorised";
        const date = receiptDate(r.date);
        if (!date) continue;
        const transaction: Transaction = applyRules(
            {
                id: r.id,
                connectionId: r.user_redbark_id,
                accountId: r.account_id,
                links: { account: recordLink("account", r.account_id) },
                accountName: accountDisplayName(r.redbark_account),
                date,
                description: r.description ?? "",
                merchant:
                    merchantBrand(r.merchant?.identity) ??
                    r.merchant_name ??
                    "",
                merchantId: r.merchant_id,
                amount: fromMinorUnits(r.amount, r.currency),
                currency: r.currency?.toUpperCase() ?? "UNKNOWN",
                status: r.status ?? "posted",
                category: a?.category ?? bankCategory,
                categoryColour: null,
                categoryIcon: null,
                note: a?.note ?? "",
                isTransfer: a?.is_transfer ?? r.source_transfer ?? false,
                categorisedBy: a ? "you" : "bank",
            },
            mappedRules,
        );

        if (!matchesTransactionCategory(transaction.category, q)) continue;
        if (transaction.isTransfer) {
            coverage.transfers++;
            continue;
        }

        // Keep expense amounts in minor units and classify incoming receipts separately
        if (transaction.currency !== currency) {
            coverage.excludedCurrencyCount++;
            if (!coverage.excludedCurrencies.includes(transaction.currency))
                coverage.excludedCurrencies.push(transaction.currency);
            continue;
        }
        if (transaction.amount === null || r.amount === null) {
            coverage.unavailable++;
            continue;
        }
        if (r.amount < 0)
            entries.push({
                date,
                cents: r.amount,
                category: transaction.category,
                source: "other",
                links: {
                    account: recordLink("account", r.account_id),
                    source: null,
                },
            });
        if (r.amount > 0)
            candidates.push({
                source: {
                    provider: "bank",
                    connectionId: r.user_redbark_id,
                    accountId: r.account_id,
                    transactionId: r.id,
                },
                providerAccount: r.account_id,
                accountName: transaction.accountName,
                date,
                description: transaction.description,
                customerId: null,
                metadata: {},
                currency,
                amount: transaction.amount,
                fee: 0,
                net: transaction.amount,
                kind: "income",
                observedAt: r.observed_at,
            });
    }

    const classified = await classifyIncomeCandidates(db, user, candidates);

    // Recover original minor units for classified income to avoid converting twice
    const cents = new Map(
        inPeriod.map((r) => [
            sourceKey({
                provider: "bank",
                connectionId: r.user_redbark_id,
                accountId: r.account_id,
                transactionId: r.id,
            }),
            r.amount,
        ]),
    );

    for (const r of classified) {
        if (r.target?.type === "transfer") {
            coverage.transfers++;
            continue;
        }
        if (r.target?.type === "ignore") {
            coverage.ignored++;
            continue;
        }
        const amount = cents.get(sourceKey(r.source));
        if (amount === null || amount === undefined) continue;
        entries.push({
            date: r.date,
            links: {
                account:
                    r.source.provider === "bank"
                        ? recordLink("account", r.source.accountId)
                        : null,
                source:
                    r.target && "id" in r.target
                        ? recordLink(r.target.type, r.target.id)
                        : null,
            },
            cents: amount,
            category: "",
            source:
                r.target?.type === "employment" || r.target?.type === "rental"
                    ? r.target.type
                    : "other",
        });
    }

    coverage.excludedCurrencies.sort();

    return aggregateCashFlow(
        entries,
        { ...q, from: filterDay(q.from), to: filterDay(q.to) },
        coverage,
        currency,
    );
};

/** Reads a non-empty brand from unverified merchant identity data. */
const merchantBrand = (identity: unknown): string | null => {
    if (!identity || typeof identity !== "object" || !("brand" in identity))
        return null;

    return typeof identity.brand === "string" && identity.brand.trim()
        ? identity.brand.trim()
        : null;
};
