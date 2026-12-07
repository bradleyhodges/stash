import "server-only";

import { incomeReceiptQuerySchema } from "@repo/shared/income/schemas";
import type {
    IncomeReceipt,
    IncomeReceipts,
    IncomeTarget,
} from "@repo/shared/income/types";
import { recordLink } from "@repo/shared/records/links";
import { type DatabaseClient, getDatabase } from "../drizzle/client";
import { queryDtoPage, sql } from "../drizzle/query";
import { fromMinorUnits } from "../money";
import { collectRows, pageRows, queryTimeout } from "../query";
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

const DEFAULT_RECEIPT_TIME_ZONE = "Australia/Perth";
const MILLISECONDS_PER_DAY = 86_400_000;
const BANK_TRANSFER_RULE_BATCH_SIZE = 200;
const MAX_ASSIGNMENT_BATCH_IDS = 40;
const MAX_ASSIGNMENT_BATCH_BYTES = 4_500;
const MAX_ASSIGNMENT_CONCURRENCY = 4;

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

type ClassifiedReceipt = IncomeReceipt & {
    links: NonNullable<IncomeReceipt["links"]>;
};

/** Classify cached receipts, then apply the view filter, pagination, and totals. */
export const readIncomeReceipts = async (
    user: string,
    query: ReceiptQuery,
): Promise<IncomeReceipts> => {
    const q = incomeReceiptQuerySchema.parse({ ...query, view: "receipts" });
    const db = getDatabase();

    // Read the provider cache and matching context independently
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
};

/** Apply owned rules and manual assignments, including linked Stripe reversal attribution. */
export const classifyIncomeCandidates = async (
    db: DatabaseClient,
    user: string,
    candidates: ReceiptCandidate[],
    knownContext?: Awaited<ReturnType<typeof incomeContext>>,
    signal?: AbortSignal,
): Promise<ClassifiedReceipt[]> => {
    if (!candidates.length) return [];
    const c = knownContext ?? (await incomeContext(db, user, signal));
    const assignments = await assignmentsByIds(
        db,
        user,
        "income_assignment",
        candidates.map((r) => r.source.transactionId),
        signal,
    );

    // Include currency, account and rental terms when building eligible destinations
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

    // Recover the complete source identity before applying manual assignments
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
            // A linked reversal inherits the original receipt unless explicitly assigned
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
            // A reversal with no same-currency original requires review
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
};

/** Read cached bank movements for the requested dates and exclude transfers. */
export const bankCandidates = async (
    db: DatabaseClient,
    user: string,
    q: ReceiptQuery,
    signal?: AbortSignal,
    timezone = DEFAULT_RECEIPT_TIME_ZONE,
): Promise<ReceiptCandidate[]> => {
    type BankRow = Pick<
        Tables<"redbark_transaction">,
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
        redbark_account: Pick<
            Tables<"redbark_account">,
            "name" | "nickname" | "institution_logo"
        >;
        redbark_category: Pick<
            Tables<"redbark_category">,
            "name" | "deleted_at"
        > | null;
        merchant: Pick<Tables<"merchant">, "merchant_name"> | null;
    };
    const [rows, rules] = await Promise.all([
        collectRows((from, to) =>
            queryDtoPage<BankRow>(
                db,
                sql`
            select t.id,t.user_redbark_id,t.account_id,t.date,t.description,t.merchant_name,t.amount,t.currency,t.observed_at,
                json_build_object('name',a.name,'nickname',a.nickname,'institution_logo',a.institution_logo) as redbark_account,
                case when c.id is null then null else json_build_object('name',c.name,'deleted_at',c.deleted_at) end as redbark_category,
                case when m.id is null then null else json_build_object('merchant_name',m.merchant_name) end as merchant
            from stash.redbark_transaction t
            join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id and a.id=t.account_id
            join stash.user_redbark u on u.id=t.user_redbark_id
            left join stash.redbark_category c on c.user_redbark_id=t.user_redbark_id and c.id=t.category_id
            left join stash.merchant m on m.id=t.merchant_id
            where a."user"=${user} and a.is_livemode=${q.mode === "live"} and u."user"=${user}
                and a.deleted_at is null and t.deleted_at is null and t.status='posted'
                and t.date>=${addDays(q.from, -1)} and t.date<${addDays(q.to, 2)}
                and ${q.bankView === "debits" ? sql`t.amount<0` : sql`(t.amount<>0 or t.amount is null)`}
                ${q.currency ? sql`and t.currency ilike ${q.currency}` : sql``}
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
                        | "pattern"
                        | "conditions"
                        | "enabled"
                        | "direction"
                        | "is_transfer"
                        | "created_at"
                    >
                >(
                    db,
                    sql`
            select id,pattern,conditions,enabled,direction,is_transfer,created_at from stash.transaction_rule
            where "user"=${user} order by created_at,id`,
                    {
                        offset: from,
                        limit: to - from + 1,
                        signal: queryTimeout(signal),
                    },
                ),
            BANK_TRANSFER_RULE_BATCH_SIZE,
        ),
    ]);

    // Match annotations by the provider's full bank identity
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
        const description = r.description ?? "";
        const amount = fromMinorUnits(r.amount, r.currency);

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
};

/** Load owned assignments or annotations in bounded batches, preserving their order. */
export const assignmentsByIds = async <
    T extends "transaction_annotation" | "income_assignment",
>(
    db: DatabaseClient,
    user: string,
    table: T,
    values: string[],
    signal?: AbortSignal,
): Promise<Tables<T>[]> => {
    const ids = [...new Set(values)];
    const batches: string[][] = [];
    let batch: string[] = [];
    let bytes = 0;

    // Bound both the number of IDs and the size of the encoded request
    for (const id of ids) {
        const size = encodeURIComponent(id).length + 3;
        if (
            batch.length &&
            (batch.length >= MAX_ASSIGNMENT_BATCH_IDS ||
                bytes + size > MAX_ASSIGNMENT_BATCH_BYTES)
        ) {
            batches.push(batch);
            batch = [];
            bytes = 0;
        }
        batch.push(id);
        bytes += size;
    }
    if (batch.length) batches.push(batch);

    // Save each completed batch at its input index so parallel reads retain order
    const results: Tables<T>[][] = [];
    let index = 0;
    await Promise.all(
        Array.from(
            { length: Math.min(MAX_ASSIGNMENT_CONCURRENCY, batches.length) },
            async () => {
                while (index < batches.length) {
                    signal?.throwIfAborted();
                    const current = index++;
                    // The allowlist contains two tables with the same owner and transaction identity columns
                    const tableName =
                        table === "income_assignment"
                            ? sql`stash.income_assignment`
                            : sql`stash.transaction_annotation`;
                    const order =
                        table === "income_assignment"
                            ? sql`transaction_id,account_id,connection_id,provider`
                            : sql`transaction_id,account_id,user_redbark_id`;
                    results[current] = await collectRows<Tables<T>>(
                        (from, to) =>
                            queryDtoPage<Tables<T>>(
                                db,
                                sql`
                    select * from ${tableName} where "user"=${user}
                    and transaction_id in (${sql.join(
                        batches[current].map((id) => sql`${id}`),
                        sql`,`,
                    )})
                    order by ${order}`,
                                {
                                    offset: from,
                                    limit: to - from + 1,
                                    signal: queryTimeout(signal),
                                },
                            ),
                    );
                }
            },
        ),
    );

    return results.flat();
};

/** Read Stripe receipts from the cache and resolve reversals to their original charges. */
export const stripeCandidates = async (
    db: DatabaseClient,
    user: string,
    q: ReceiptQuery,
    signal?: AbortSignal,
    timezone = DEFAULT_RECEIPT_TIME_ZONE,
): Promise<ReceiptCandidate[]> => {
    type StripeRow = Tables<"stripe_transaction"> & {
        stripe_connection: Pick<
            Tables<"stripe_connection">,
            "user" | "name" | "livemode"
        >;
    };
    const projection = sql`select t.*,json_build_object('user',c."user",'name',c.name,'livemode',c.livemode) as stripe_connection
        from stash.stripe_transaction t join stash.stripe_connection c on c.id=t.connection_id
        where t."user"=${user} and c."user"=${user} and c.livemode=${q.mode === "live"} and t.status='available'`;
    const rows = await collectRows((from, to) =>
        queryDtoPage<StripeRow>(
            db,
            sql`${projection}
        and t.date>=${`${addDays(q.from, -1)}T00:00:00Z`} and t.date<${`${addDays(q.to, 2)}T00:00:00Z`}
        and (t.type in ('charge','payment','refund','payment_refund','payment_failure_refund','payment_reversal','stripe_fee')
            or t.reporting_category in ('dispute','dispute_reversal','refund','refund_failure'))
        ${q.currency ? sql`and t.currency=${q.currency}` : sql``}
        order by t.date,t.connection_id,t.id`,
            {
                offset: from,
                limit: to - from + 1,
                signal: queryTimeout(signal),
            },
        ),
    );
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
            queryDtoPage<StripeRow>(
                db,
                sql`${projection}
            and t.type in ('charge','payment')
            and t.source_id in (${sql.join(
                missingSources
                    .slice(offset, offset + 20)
                    .map((id) => sql`${id}`),
                sql`,`,
            )})
            order by t.connection_id,t.id`,
                {
                    offset: from,
                    limit: to - from + 1,
                    signal: queryTimeout(signal),
                },
            ),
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
};

/** Shift a calendar date in UTC for the receipt query window. */
const addDays = (day: string, days: number): string =>
    new Date(Date.parse(`${day}T00:00:00Z`) + days * MILLISECONDS_PER_DAY)
        .toISOString()
        .slice(0, 10);
