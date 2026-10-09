import "server-only";
import { createHash } from "node:crypto";
import {
    createSupabaseServiceClient,
    type Database as DatabaseSchema,
} from "@repo/database";
import { reportWealthFailure, WealthAccessError } from "../wealth/server";
import { applyRules, detectRecurring } from "./automation";
import { fromMinorUnits } from "./money";
import type {
    SuggestionState,
    Transaction,
    TransactionCommand,
    TransactionRule,
    TransactionState,
} from "./types";

type Database = Awaited<ReturnType<typeof createSupabaseServiceClient>>;
const timeout = () => AbortSignal.timeout(15_000);
function checked<T>(
    { data, error }: { data: T; error: { code?: string } | null },
    operation: string,
): T {
    if (error) {
        reportWealthFailure(`transactions_${operation}`, error.code);
        throw new WealthAccessError(
            "Your transaction information could not be updated or loaded. Please try again",
            503,
        );
    }
    return data;
}
async function context(db: Database, userId: string) {
    const [connectionsResult, accountsResult, rulesResult] = await Promise.all([
        db
            .from("user_redbark")
            .select("id")
            .eq("user", userId)
            .limit(100)
            .abortSignal(timeout()),
        db
            .from("redbark_account")
            .select("id,name,user_redbark_id")
            .eq("user", userId)
            .is("deleted_at", null)
            .limit(1000)
            .abortSignal(timeout()),
        db
            .from("transaction_rule")
            .select("id,name,pattern,category,direction,is_transfer,enabled")
            .eq("user", userId)
            .order("created_at")
            .limit(201)
            .abortSignal(timeout()),
    ]);
    const connections = checked(connectionsResult, "connections") ?? [];
    const accounts = checked(accountsResult, "accounts") ?? [];
    const rules: TransactionRule[] = (checked(rulesResult, "rules") ?? []).map(
        (row) => ({
            id: row.id,
            name: row.name,
            pattern: row.pattern,
            category: row.category,
            direction: row.direction as TransactionRule["direction"],
            isTransfer: row.is_transfer,
            enabled: row.enabled,
        }),
    );
    if (rules.length > 200)
        throw new WealthAccessError(
            "Reduce the number of transaction rules before continuing",
            409,
        );
    return {
        connections: connections.map((row) => row.id),
        accounts: accounts
            .filter((row) =>
                connections.some(
                    (connection) => connection.id === row.user_redbark_id,
                ),
            )
            .map((row) => ({ id: row.id, name: row.name ?? "Account" })),
        rules,
    };
}
const selection =
    "id,user_redbark_id,account_id,date,description,merchant_name,merchant_id,amount,currency,status,category_id" as const;
type FeedRow = {
    id: string;
    user_redbark_id: string;
    account_id: string;
    date: string | null;
    description: string | null;
    merchant_name: string | null;
    merchant_id: string | null;
    amount: number | null;
    currency: string | null;
    status: string | null;
    category_id: string | null;
};

const LOOKUP_IDS = 50;
const LOOKUP_BYTES = 6000;
const LOOKUP_CONCURRENCY = 4;

/** PostgREST filters are URL-encoded; bound both count and bytes before the gateway. */
function lookupBatches(values: string[]): string[][] {
    const batches: string[][] = [];
    let batch: string[] = [];
    let bytes = 0;
    for (const value of new Set(values)) {
        const quoted = /[,()]/.test(value) ? `"${value}"` : value;
        // Includes extra parameter overhead, conservatively budgeting delimiters too.
        const size = new URLSearchParams({ value: quoted }).toString().length;
        if (size > LOOKUP_BYTES) {
            reportWealthFailure(
                "transactions_lookup_bounds",
                "reference_too_long",
            );
            throw new WealthAccessError(
                "Your transaction information could not be updated or loaded. Please try again",
                503,
            );
        }
        if (
            batch.length &&
            (batch.length >= LOOKUP_IDS || bytes + size > LOOKUP_BYTES)
        ) {
            batches.push(batch);
            batch = [];
            bytes = 0;
        }
        batch.push(value);
        bytes += size;
    }
    if (batch.length) batches.push(batch);
    return batches;
}

async function shape(
    db: Database,
    userId: string,
    rows: FeedRow[],
    ctx: Awaited<ReturnType<typeof context>>,
): Promise<Transaction[]> {
    if (!rows.length) return [];
    const annotations = new Map<
        string,
        DatabaseSchema["public"]["Tables"]["transaction_annotation"]["Row"]
    >();
    const categories = new Map<string, string | null>();
    const merchants = new Map<string, string | null>();
    const lookups: (() => Promise<void>)[] = [];
    const annotationGroups = new Map<
        string,
        { connection: string; account: string; ids: string[] }
    >();
    for (const row of rows) {
        const key = JSON.stringify([row.user_redbark_id, row.account_id]);
        const group = annotationGroups.get(key) ?? {
            connection: row.user_redbark_id,
            account: row.account_id,
            ids: [],
        };
        group.ids.push(row.id);
        annotationGroups.set(key, group);
    }
    for (const group of annotationGroups.values()) {
        for (const ids of lookupBatches(group.ids)) {
            lookups.push(async () => {
                const result = await db
                    .from("transaction_annotation")
                    .select("*")
                    .eq("user", userId)
                    .eq("user_redbark_id", group.connection)
                    .eq("account_id", group.account)
                    .in("transaction_id", ids)
                    .limit(ids.length)
                    .abortSignal(timeout());
                for (const row of checked(result, "annotations") ?? [])
                    annotations.set(
                        JSON.stringify([
                            row.user_redbark_id,
                            row.account_id,
                            row.transaction_id,
                        ]),
                        row,
                    );
            });
        }
    }
    for (const ids of lookupBatches(ctx.connections)) {
        lookups.push(async () => {
            const result = await db
                .from("redbark_category")
                .select("id,user_redbark_id,name")
                .in("user_redbark_id", ids)
                .is("deleted_at", null)
                .limit(1000)
                .abortSignal(timeout());
            for (const row of checked(result, "categories") ?? [])
                categories.set(
                    JSON.stringify([row.user_redbark_id, row.id]),
                    row.name,
                );
        });
    }
    for (const ids of lookupBatches(
        rows.flatMap((row) => (row.merchant_id ? [row.merchant_id] : [])),
    )) {
        lookups.push(async () => {
            const result = await db
                .from("merchant")
                .select("id,merchant_name")
                .in("id", ids)
                .limit(ids.length)
                .abortSignal(timeout());
            for (const row of checked(result, "merchants") ?? [])
                merchants.set(row.id, row.merchant_name);
        });
    }
    // Share one concurrency budget across all enrichment families, including empty lists.
    for (let offset = 0; offset < lookups.length; offset += LOOKUP_CONCURRENCY)
        await Promise.all(
            lookups
                .slice(offset, offset + LOOKUP_CONCURRENCY)
                .map((lookup) => lookup()),
        );
    const accounts = new Map(ctx.accounts.map((row) => [row.id, row.name]));
    return rows.map((row) => {
        const annotation = annotations.get(
            JSON.stringify([row.user_redbark_id, row.account_id, row.id]),
        );
        return applyRules(
            {
                id: row.id,
                connectionId: row.user_redbark_id,
                accountId: row.account_id,
                accountName: accounts.get(row.account_id) ?? "Archived account",
                date: row.date,
                description: row.description ?? "",
                merchant:
                    (row.merchant_id ? merchants.get(row.merchant_id) : null) ??
                    row.merchant_name ??
                    "",
                merchantId: row.merchant_id,
                amount: fromMinorUnits(row.amount, row.currency),
                currency: row.currency?.toUpperCase() ?? "XXX",
                status: row.status ?? "unknown",
                category:
                    annotation?.category ??
                    categories.get(
                        JSON.stringify([row.user_redbark_id, row.category_id]),
                    ) ??
                    "Uncategorised",
                note: annotation?.note ?? "",
                isTransfer:
                    annotation?.is_transfer ??
                    /transfer/i.test(
                        categories.get(
                            JSON.stringify([
                                row.user_redbark_id,
                                row.category_id,
                            ]),
                        ) ?? "",
                    ),
                categorisedBy: annotation ? "you" : "bank",
            },
            ctx.rules,
        );
    });
}
/** Reads the owned, synchronised cache only. No provider request occurs here. */
export async function readTransactions(
    userId: string,
    filters: {
        page: number;
        search: string;
        account: string;
        from: string;
        to: string;
    },
): Promise<TransactionState> {
    const db = await createSupabaseServiceClient();
    const ctx = await context(db, userId);
    const empty = {
        transactions: [],
        rules: ctx.rules,
        accounts: ctx.accounts,
        page: filters.page,
        limit: 50,
        total: 0,
    };
    if (!ctx.connections.length || !ctx.accounts.length) return empty;
    let query = db
        .from("redbark_transaction")
        .select(selection, { count: "exact" })
        .in("user_redbark_id", ctx.connections)
        .in(
            "account_id",
            ctx.accounts.map((row) => row.id),
        )
        .is("deleted_at", null);
    if (filters.account) query = query.eq("account_id", filters.account);
    if (filters.from) query = query.gte("date", filters.from);
    if (filters.to) query = query.lt("date", `${filters.to}T99`);
    if (filters.search)
        query = query.ilike(
            "description",
            `%${filters.search.replace(/[\\%_]/g, "\\$&")}%`,
        );
    const result = await query
        .order("date", { ascending: false, nullsFirst: false })
        .order("id")
        .range((filters.page - 1) * 50, filters.page * 50 - 1)
        .abortSignal(timeout());
    return {
        ...empty,
        transactions: await shape(
            db,
            userId,
            checked(result, "list") ?? [],
            ctx,
        ),
        total: result.count ?? 0,
    };
}
/** Limit scans to the latest 5,000 rows and disclose the sample boundary. */
export async function readSuggestions(
    userId: string,
): Promise<SuggestionState> {
    const db = await createSupabaseServiceClient();
    const ctx = await context(db, userId);
    if (!ctx.connections.length || !ctx.accounts.length)
        return { suggestions: [], sampleSize: 0, limited: false };
    const transactions: Transaction[] = [];
    let limited = false;
    for (let page = 0; page < 10; page++) {
        const result = await db
            .from("redbark_transaction")
            .select(selection)
            .in("user_redbark_id", ctx.connections)
            .in(
                "account_id",
                ctx.accounts.map((row) => row.id),
            )
            .is("deleted_at", null)
            .eq("status", "posted")
            .order("date", { ascending: false })
            .order("id")
            .range(page * 500, page * 500 + 499)
            .abortSignal(timeout());
        const rows = checked(result, "recurring") ?? [];
        transactions.push(...(await shape(db, userId, rows, ctx)));
        if (rows.length < 500) break;
        if (page === 9) limited = true;
    }
    const candidates = detectRecurring(
        transactions,
        new Date().toISOString().slice(0, 10),
    ).map((row) => ({
        ...row,
        key: createHash("sha256").update(row.key).digest("hex"),
    }));
    const decided = new Set<string>();
    // Ask only about candidate keys in bounded batches; old decisions cannot hide new ones.
    for (let offset = 0; offset < candidates.length; offset += 100) {
        const keys = candidates
            .slice(offset, offset + 100)
            .map((row) => row.key);
        const rows =
            checked(
                await db
                    .from("recurring_decision")
                    .select("group_key")
                    .eq("user", userId)
                    .in("group_key", keys)
                    .abortSignal(timeout()),
                "decisions",
            ) ?? [];
        for (const row of rows) decided.add(row.group_key);
    }
    const suggestions = candidates.filter((row) => !decided.has(row.key));
    return { suggestions, sampleSize: transactions.length, limited };
}
export async function updateTransactions(
    userId: string,
    command: TransactionCommand,
) {
    const db = await createSupabaseServiceClient();
    if (command.action === "annotate") {
        checked(
            await db
                .rpc("stash_annotate_transaction", {
                    p_user: userId,
                    p_connection: command.connectionId,
                    p_account: command.accountId,
                    p_transaction: command.transactionId,
                    p_category: command.category,
                    p_note: command.note,
                    p_transfer: command.isTransfer,
                })
                .abortSignal(timeout()),
            "annotate",
        );
    } else if (command.action === "rule.save") {
        const { rule } = command;
        checked(
            await db
                .rpc("stash_save_rule", {
                    p_user: userId,
                    p_id: rule.id,
                    p_name: rule.name,
                    p_pattern: rule.pattern,
                    p_category: rule.category,
                    p_direction: rule.direction,
                    p_transfer: rule.isTransfer,
                    p_enabled: rule.enabled,
                })
                .abortSignal(timeout()),
            "rule_save",
        );
    } else if (command.action === "rule.delete") {
        checked(
            await db
                .from("transaction_rule")
                .delete()
                .eq("user", userId)
                .eq("id", command.id)
                .abortSignal(timeout()),
            "rule_delete",
        );
    } else {
        const existing = checked(
            await db
                .from("recurring_decision")
                .select("decision")
                .eq("user", userId)
                .eq("group_key", command.key)
                .abortSignal(timeout())
                .maybeSingle(),
            "decision_check",
        );
        if (existing) return { success: true };
        const suggestion = (await readSuggestions(userId)).suggestions.find(
            (row) => row.key === command.key,
        );
        if (!suggestion)
            throw new WealthAccessError(
                "This suggestion has changed. Refresh to review the latest payments",
                409,
            );
        checked(
            await db
                .rpc("stash_decide_recurring", {
                    p_user: userId,
                    p_key: command.key,
                    p_decision:
                        command.action === "recurring.accept"
                            ? "accepted"
                            : "dismissed",
                    p_name: suggestion.name.slice(0, 120),
                    p_direction: suggestion.direction,
                    p_amount: suggestion.amount,
                    p_currency: suggestion.currency,
                    p_frequency: suggestion.frequency,
                    p_due: suggestion.nextDue,
                })
                .abortSignal(timeout()),
            "decision",
        );
    }
    return { success: true };
}
