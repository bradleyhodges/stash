import "server-only";
import {
    type ReceiptCandidate,
    receiptDate,
    sourceKey,
} from "../income/matching";
import { assignmentsByIds, classifyIncomeCandidates } from "../income/receipts";
import { fromMinorUnits } from "../money";
import { collectRows, queryTimeout } from "../query";
import { recordLink } from "../records/links";
import { createSupabaseServiceClient } from "../server";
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
import type { Transaction, TransactionRule } from "./types";

function merchantBrand(identity: unknown) {
    if (!identity || typeof identity !== "object" || !("brand" in identity))
        return null;
    return typeof identity.brand === "string" && identity.brand.trim()
        ? identity.brand.trim()
        : null;
}

/** Cache-only bank reporting. Both the connection and account must belong to the caller. */
export async function readCashFlow(
    user: string,
    filters: CashFlowFilters,
    signal?: AbortSignal,
): Promise<CashFlow> {
    const q = cashFlowFilters.parse(filters);
    const db = await createSupabaseServiceClient();
    const [rows, rules] = await Promise.all([
        collectRows((from, to) => {
            let query = db
                .from("redbark_transaction")
                .select(
                    "id,user_redbark_id,account_id,date,description,merchant_name,merchant_id,amount,currency,status,observed_at,redbark_account!redbark_transaction_user_redbark_id_account_id_fkey!inner(name,nickname,user,deleted_at),user_redbark!inner(user),redbark_category(name,deleted_at),merchant(merchant_name,identity),search_merchant:merchant()",
                )
                .eq("redbark_account.user", user)
                .eq("user_redbark.user", user)
                .is("redbark_account.deleted_at", null)
                .is("deleted_at", null)
                .eq("status", "posted")
                // The provider stores both calendar dates and timestamps. Filter precisely after Perth normalisation.
                .gte("date", addFlowDays(filterDay(q.from), -1))
                .lt("date", addFlowDays(filterDay(q.to), 2))
                .order("date")
                .order("user_redbark_id")
                .order("account_id")
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal));
            const accounts = selectedAccounts(q);
            if (accounts.length) query = query.in("account_id", accounts);
            if (q.search) {
                const { pattern, filter } = transactionSearch(q.search);
                query = query
                    .ilike("search_merchant.identity->>brand", pattern)
                    .or(filter);
            }
            return query;
        }),
        collectRows(
            (from, to) =>
                db
                    .from("transaction_rule")
                    .select(
                        "id,name,pattern,conditions,category,direction,is_transfer,enabled",
                    )
                    .eq("user", user)
                    .order("created_at")
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout(signal)),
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
    const key = (connection: string, account: string, id: string) =>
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
                isTransfer: a?.is_transfer ?? /transfer/i.test(bankCategory),
                categorisedBy: a ? "you" : "bank",
            },
            mappedRules,
        );
        if (!matchesTransactionCategory(transaction.category, q)) continue;
        if (transaction.isTransfer) {
            coverage.transfers++;
            continue;
        }
        if (transaction.currency !== "AUD") {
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
                currency: "AUD",
                amount: transaction.amount,
                fee: 0,
                net: transaction.amount,
                kind: "income",
                observedAt: r.observed_at,
            });
    }
    const classified = await classifyIncomeCandidates(db, user, candidates);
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
    );
}
