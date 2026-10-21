import "server-only";
import { fromMinorUnits } from "../money";
import { collectRows, pageRows, queryTimeout } from "../query";
import { recordLink } from "../records/links";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import { stripeMajor } from "../stripe/money";
import {
    matchesRuleConditions,
    readRuleConditions,
} from "../transactions/rule-conditions";
import type { Tables } from "../types/supabase";
import { accountDisplayName } from "../wealth/account-name";
import {
    classifyReceipt,
    type ReceiptCandidate,
    receiptDate,
    receiptTotals,
    sourceKey,
    type TargetDetails,
    targetKey,
} from "./matching";
import { incomeContext, ruleDto } from "./read";
import { incomeReceiptQuerySchema } from "./schemas";
import type { IncomeReceipts, IncomeTarget } from "./types";

export interface ReceiptQuery {
    from: string;
    to: string;
    provider: "bank" | "stripe";
    currency?: string;
    mode: "live" | "test";
    bankView?: "receipts" | "debits";
    page: number;
    limit: number;
}
const addDays = (day: string, days: number) =>
    new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000)
        .toISOString()
        .slice(0, 10);
export async function bankCandidates(
    db: SupabaseClient,
    user: string,
    q: ReceiptQuery,
    signal?: AbortSignal,
    timezone = "Australia/Perth",
): Promise<ReceiptCandidate[]> {
    const [rows, rules] = await Promise.all([
        collectRows((from, to) => {
            let query = db
                .from("redbark_transaction")
                .select(
                    "id,user_redbark_id,account_id,date,description,merchant_name,amount,currency,observed_at,redbark_account!redbark_transaction_user_redbark_id_account_id_fkey!inner(name,nickname,institution_logo,user,deleted_at),user_redbark!inner(user),redbark_category(name,deleted_at),merchant(merchant_name)",
                )
                .eq("redbark_account.user", user)
                .eq("redbark_account.is_livemode", true)
                .eq("user_redbark.user", user)
                .is("redbark_account.deleted_at", null)
                .is("deleted_at", null)
                .eq("status", "posted")
                .gte("date", addDays(q.from, -1))
                .lt("date", addDays(q.to, 2))
                .order("date")
                .order("user_redbark_id")
                .order("account_id")
                .order("id")
                .range(from, to);
            query =
                q.bankView === "debits"
                    ? query.lt("amount", 0)
                    : query.or("amount.neq.0,amount.is.null");
            if (q.currency) query = query.ilike("currency", q.currency);
            return query.abortSignal(queryTimeout(signal));
        }),
        collectRows(
            (from, to) =>
                db
                    .from("transaction_rule")
                    .select(
                        "id,pattern,conditions,enabled,direction,is_transfer,created_at",
                    )
                    .eq("user", user)
                    .order("created_at")
                    .order("id")
                    .range(from, to)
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
    const annotationMap = new Map(
        annotations.map((a) => [
            JSON.stringify([a.user_redbark_id, a.account_id, a.transaction_id]),
            a,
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
        const date = receiptDate(r.date, timezone);
        if (!date || date < q.from || date > q.to) return [];
        const description = r.description ?? "",
            amount = fromMinorUnits(r.amount, r.currency);
        const text =
            `${r.merchant?.merchant_name ?? r.merchant_name ?? ""} ${description}`.toLowerCase();
        const rule = matchableRules.find(
            (rule) =>
                rule.enabled &&
                (rule.direction === "any" ||
                    (rule.direction === "income" &&
                        amount !== null &&
                        amount > 0) ||
                    (rule.direction === "expense" &&
                        amount !== null &&
                        amount < 0)) &&
                matchesRuleConditions(text, rule),
        );
        const annotation = annotationMap.get(
            JSON.stringify([r.user_redbark_id, r.account_id, r.id]),
        );
        if (
            annotation?.is_transfer ??
            rule?.is_transfer ??
            (!r.redbark_category?.deleted_at &&
                /transfer/i.test(r.redbark_category?.name ?? ""))
        )
            return [];
        return [
            {
                source: {
                    provider: "bank" as const,
                    connectionId: r.user_redbark_id,
                    accountId: r.account_id,
                    transactionId: r.id,
                },
                providerAccount: r.account_id,
                accountName: accountDisplayName(r.redbark_account),
                accountLogo: r.redbark_account.institution_logo,
                date,
                description,
                customerId: null,
                metadata: {},
                currency: (r.currency ?? "UNKNOWN").toUpperCase(),
                amount,
                fee: 0,
                net: amount,
                kind:
                    amount !== null && amount < 0
                        ? ("refund" as const)
                        : ("income" as const),
                observedAt: r.observed_at,
            },
        ];
    });
}
/** Bound URL sizes and query concurrency for composite-identity receipt annotations. */
export async function assignmentsByIds<
    T extends "transaction_annotation" | "income_assignment",
>(
    db: SupabaseClient,
    user: string,
    table: T,
    values: string[],
    signal?: AbortSignal,
): Promise<Tables<T>[]> {
    const ids = [...new Set(values)],
        batches: string[][] = [];
    let batch: string[] = [],
        bytes = 0;
    for (const id of ids) {
        const size = encodeURIComponent(id).length + 3;
        if (batch.length && (batch.length >= 40 || bytes + size > 4500)) {
            batches.push(batch);
            batch = [];
            bytes = 0;
        }
        batch.push(id);
        bytes += size;
    }
    if (batch.length) batches.push(batch);
    const results: Tables<T>[][] = [];
    let index = 0;
    await Promise.all(
        Array.from({ length: Math.min(4, batches.length) }, async () => {
            while (index < batches.length) {
                signal?.throwIfAborted();
                const current = index++;
                // The allowlist contains two tables with the same owner and transaction identity columns.
                const fetchPage = (from: number, to: number) =>
                    table === "income_assignment"
                        ? db
                              .from("income_assignment")
                              .select("*")
                              .eq("user", user)
                              .in("transaction_id", batches[current])
                              .order("transaction_id")
                              .order("account_id")
                              .order("connection_id")
                              .order("provider")
                              .range(from, to)
                              .abortSignal(queryTimeout(signal))
                        : db
                              .from("transaction_annotation")
                              .select("*")
                              .eq("user", user)
                              .in("transaction_id", batches[current])
                              .order("transaction_id")
                              .order("account_id")
                              .order("user_redbark_id")
                              .range(from, to)
                              .abortSignal(queryTimeout(signal));
                results[current] = (await collectRows<
                    | Tables<"transaction_annotation">
                    | Tables<"income_assignment">
                >(fetchPage)) as Tables<T>[];
            }
        }),
    );
    return results.flat();
}
export async function stripeCandidates(
    db: SupabaseClient,
    user: string,
    q: ReceiptQuery,
    signal?: AbortSignal,
    timezone = "Australia/Perth",
): Promise<ReceiptCandidate[]> {
    const rows = await collectRows((from, to) => {
        let query = db
            .from("stripe_transaction")
            .select("*,stripe_connection!inner(user,name,livemode)")
            .eq("user", user)
            .eq("stripe_connection.user", user)
            .eq("stripe_connection.livemode", q.mode === "live")
            .eq("status", "available")
            .gte("date", `${addDays(q.from, -1)}T00:00:00Z`)
            .lt("date", `${addDays(q.to, 2)}T00:00:00Z`)
            .or(
                "type.in.(charge,payment,refund,payment_refund,payment_failure_refund,payment_reversal,stripe_fee),reporting_category.in.(dispute,dispute_reversal,refund,refund_failure)",
            )
            .order("date")
            .order("connection_id")
            .order("id")
            .range(from, to)
            .abortSignal(queryTimeout(signal));
        if (q.currency) query = query.eq("currency", q.currency);
        return query;
    });
    const originalBySource = new Map(
        rows
            .filter(
                (r) =>
                    r.source_id &&
                    (r.type === "charge" || r.type === "payment"),
            )
            .map((r) => [JSON.stringify([r.connection_id, r.source_id]), r]),
    );
    const missingSources = [
        ...new Set(
            rows.flatMap((row) =>
                row.related_source_id &&
                !originalBySource.has(
                    JSON.stringify([row.connection_id, row.related_source_id]),
                )
                    ? [row.related_source_id]
                    : [],
            ),
        ),
    ];
    // Refunds can arrive long after a charge; fetch the exact owned originals instead of guessing from descriptions.
    for (let offset = 0; offset < missingSources.length; offset += 20) {
        const originals = await collectRows((from, to) =>
            db
                .from("stripe_transaction")
                .select("*,stripe_connection!inner(user,name,livemode)")
                .eq("user", user)
                .eq("stripe_connection.user", user)
                .eq("stripe_connection.livemode", q.mode === "live")
                .eq("status", "available")
                .in("type", ["charge", "payment"])
                .in("source_id", missingSources.slice(offset, offset + 20))
                .order("connection_id")
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        );
        for (const original of originals) {
            const key = JSON.stringify([
                original.connection_id,
                original.source_id,
            ]);
            if (originalBySource.has(key)) continue;
            originalBySource.set(key, original);
            rows.push(original);
        }
    }
    return rows.map((r) => {
        const original = originalBySource.get(
            JSON.stringify([r.connection_id, r.related_source_id]),
        );
        return {
            source: {
                provider: "stripe",
                connectionId: r.connection_id,
                transactionId: r.id,
            },
            providerAccount: r.connection_id,
            relatedSource: original
                ? {
                      provider: "stripe" as const,
                      connectionId: r.connection_id,
                      transactionId: original.id,
                  }
                : undefined,
            accountName: r.stripe_connection.name,
            date: receiptDate(r.date, timezone) ?? "",
            description: r.description,
            customerId: r.customer_id,
            metadata: r.metadata as Record<string, string>,
            currency: r.currency,
            amount: stripeMajor(r.amount, r.currency),
            fee: stripeMajor(r.fee, r.currency),
            net: stripeMajor(r.net, r.currency),
            kind:
                r.type === "stripe_fee"
                    ? "fee"
                    : r.amount < 0
                      ? "refund"
                      : "income",
            observedAt: r.observed_at,
            isReversal: !["charge", "payment", "stripe_fee"].includes(r.type),
        };
    });
}
/** Reads only cached receipts. Matching and totals are explicit application functions. */
export async function readIncomeReceipts(
    user: string,
    query: ReceiptQuery,
): Promise<IncomeReceipts> {
    const q = incomeReceiptQuerySchema.parse({ ...query, view: "receipts" }),
        db = await createSupabaseServiceClient();
    const [c, candidates] = await Promise.all([
        incomeContext(db, user),
        q.provider === "bank"
            ? bankCandidates(db, user, q)
            : stripeCandidates(db, user, q),
    ]);
    const receipts = (
        await classifyIncomeCandidates(db, user, candidates, c)
    ).filter(
        (r) =>
            r.date >= q.from &&
            r.date <= q.to &&
            (r.source.provider === "stripe" ||
                (q.bankView === "debits"
                    ? r.kind === "refund"
                    : r.kind === "income" || !!r.target)),
    );
    const page = pageRows(receipts, q.page, q.limit);
    return {
        receipts: page.rows,
        pagination: page.pagination,
        totals: receiptTotals(receipts),
        filter: {
            from: q.from,
            to: q.to,
            provider: q.provider,
            currency: q.currency ?? null,
            mode: q.mode,
        },
    };
}

/** Reuse the same owned assignment and rule classification for receipts and cash-flow reporting. */
export async function classifyIncomeCandidates(
    db: SupabaseClient,
    user: string,
    candidates: ReceiptCandidate[],
    knownContext?: Awaited<ReturnType<typeof incomeContext>>,
    signal?: AbortSignal,
) {
    if (!candidates.length) return [];
    const c = knownContext ?? (await incomeContext(db, user, signal));
    const assignments = await assignmentsByIds(
        db,
        user,
        "income_assignment",
        candidates.map((r) => r.source.transactionId),
        signal,
    );
    const targets = new Map<string, TargetDetails>();
    for (const e of c.employmentDtos)
        targets.set(targetKey("employment", e.id), {
            currency: e.currency,
            account: e.linkedAccountId,
            name: e.employerName,
        });
    for (const r of c.rentalDtos)
        targets.set(targetKey("rental", r.id), {
            currency: r.currency,
            account: r.linkedAccountId,
            name: r.name,
            matchFrom: r.matchFrom,
            matchThrough: r.matchThrough,
        });
    const assigned = new Map<string, IncomeTarget>();
    for (const a of assignments) {
        if (a.provider !== "bank" && a.provider !== "stripe") continue;
        const target: IncomeTarget | null =
            a.target_type === "transfer" || a.target_type === "ignore"
                ? { type: a.target_type }
                : a.target_type === "employment" || a.target_type === "rental"
                  ? { type: a.target_type, id: a.target_id ?? "" }
                  : null;
        if (target)
            assigned.set(
                sourceKey(
                    a.provider === "bank"
                        ? {
                              provider: "bank",
                              connectionId: a.connection_id,
                              accountId: a.account_id,
                              transactionId: a.transaction_id,
                          }
                        : {
                              provider: "stripe",
                              connectionId: a.connection_id,
                              transactionId: a.transaction_id,
                          },
                ),
                target,
            );
    }
    const rules = c.rules.map((r) => ruleDto(r, c.stripe));
    const classified = new Map(
        candidates.map((r) => [
            sourceKey(r.source),
            classifyReceipt(r, rules, assigned, targets),
        ]),
    );
    return candidates
        .map((r) => {
            const original = r.relatedSource
                ? classified.get(sourceKey(r.relatedSource))
                : null;
            const receipt =
                classified.get(sourceKey(r.source)) ??
                classifyReceipt(r, rules, assigned, targets);
            const explicitlyAssigned =
                assigned.has(sourceKey(r.source)) &&
                ["manual", "ignored", "transfer"].includes(
                    receipt.classification,
                );
            if (original && original.currency === receipt.currency)
                receipt.relatedPaymentDate = original.date;
            if (
                !explicitlyAssigned &&
                original &&
                original.currency === receipt.currency
            ) {
                receipt.target = original.target;
                receipt.targetName = original.targetName;
                receipt.classification = original.classification;
                receipt.matchingRuleIds = original.matchingRuleIds;
            }
            if (
                r.isReversal &&
                !explicitlyAssigned &&
                (!original || original.currency !== receipt.currency)
            ) {
                receipt.target = null;
                receipt.targetName = null;
                receipt.classification = "unassigned";
            }
            return {
                ...receipt,
                links: {
                    account:
                        receipt.source.provider === "bank"
                            ? recordLink("account", receipt.source.accountId)
                            : null,
                    stripe:
                        receipt.source.provider === "stripe"
                            ? recordLink("stripe", receipt.source.connectionId)
                            : null,
                    target:
                        receipt.target && "id" in receipt.target
                            ? recordLink(receipt.target.type, receipt.target.id)
                            : null,
                },
            };
        })
        .sort((a, b) =>
            a.date === b.date
                ? sourceKey(a.source) < sourceKey(b.source)
                    ? -1
                    : 1
                : a.date > b.date
                  ? -1
                  : 1,
        );
}
