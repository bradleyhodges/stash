import "server-only";
import { createHash } from "node:crypto";
import {
    createSupabaseServiceClient,
    type Database as DatabaseSchema,
} from "@repo/database";
import { collectRows, DomainError, queryTimeout } from "@repo/database/query";
import { recordHref, recordLink } from "@repo/database/records/links";
import { transactionHref } from "@repo/database/records/transaction-links";
import { readTransactionCategories } from "@repo/database/transactions/categories";
import {
    readTransactionFeed,
    type TransactionFeedRow,
} from "@repo/database/transactions/feed";
import {
    filterDay,
    matchesTransactionCategory,
    matchesTransactionDate,
    selectedAccounts,
    shiftFilterDay,
    type TransactionSelection,
} from "@repo/database/transactions/filters";
import { readRuleConditions } from "@repo/database/transactions/rule-conditions";
import { transactionSearch } from "@repo/database/transactions/search";
import type { RecurringSuggestionWithEvidence } from "@repo/database/transactions/types";
import { writeTransaction } from "@repo/database/transactions/write";
import { accountDisplayName } from "@repo/database/wealth/account-name";
import { reportWealthFailure, WealthAccessError } from "../wealth/server";
import { applyRules, detectRecurring } from "./automation";
import { fromMinorUnits } from "./money";
import { safeLogo, type TransferAccount, transactionKey } from "./presentation";
import { presentTransactions } from "./presentation-server";
import type {
    SuggestionState,
    Transaction,
    TransactionCategory,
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
    const [connectionsResult, accountsResult, rulesResult, categories] =
        await Promise.all([
            db
                .from("user_redbark")
                .select("id")
                .eq("user", userId)
                .limit(100)
                .abortSignal(timeout()),
            db
                .from("redbark_account")
                .select(
                    "id,name,nickname,user_redbark_id,account_number,institution_logo",
                )
                .eq("user", userId)
                .is("deleted_at", null)
                .limit(1000)
                .abortSignal(timeout()),
            db
                .from("transaction_rule")
                .select(
                    "id,name,pattern,conditions,category,direction,is_transfer,enabled",
                )
                .eq("user", userId)
                .order("created_at")
                .order("id")
                .limit(201)
                .abortSignal(timeout()),
            readTransactionCategories(userId, db),
        ]);
    const connections = checked(connectionsResult, "connections") ?? [];
    const accounts = checked(accountsResult, "accounts") ?? [];
    const rules: TransactionRule[] = (checked(rulesResult, "rules") ?? []).map(
        (row) => ({
            id: row.id,
            name: row.name,
            pattern: row.pattern,
            conditions:
                row.conditions == null
                    ? undefined
                    : readRuleConditions(row.conditions, row.pattern),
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
            .map((row) => ({
                id: row.id,
                href: recordHref("account", row.id),
                name: accountDisplayName(row),
                lastFour: row.account_number?.slice(-4) ?? null,
                institutionLogo: safeLogo(row.institution_logo),
            })),
        rules,
        categories,
        transferAccounts: accounts
            .filter((row) =>
                connections.some((c) => c.id === row.user_redbark_id),
            )
            .map((row) => ({
                id: row.id,
                connectionId: row.user_redbark_id ?? "",
                name: accountDisplayName(row),
                number: row.account_number,
                logo: safeLogo(row.institution_logo),
            })),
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

type CategoryAppearance = {
    name: string | null;
    colour: string | null;
    icon: string | null;
};

function present(value: string | null) {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
}

const LOOKUP_IDS = 50;
const LOOKUP_BYTES = 6000;
const LOOKUP_CONCURRENCY = 4;

function merchantBrand(
    value: DatabaseSchema["public"]["Tables"]["merchant"]["Row"]["identity"],
) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return null;
    const brand = (value as Record<string, unknown>).brand;
    return typeof brand === "string" && brand.trim() ? brand.trim() : null;
}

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
    const categories = new Map<string, CategoryAppearance>();
    const categoriesByName = new Map<string, CategoryAppearance>();
    const merchantBrands = new Map<string, string>();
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
                .select("id,user_redbark_id,name,color,icon")
                .in("user_redbark_id", ids)
                .is("deleted_at", null)
                .limit(1000)
                .abortSignal(timeout());
            for (const row of checked(result, "categories") ?? []) {
                const appearance = {
                    name: row.name,
                    colour: present(row.color),
                    icon: present(row.icon),
                };
                categories.set(
                    JSON.stringify([row.user_redbark_id, row.id]),
                    appearance,
                );
                if (!row.name) continue;
                const nameKey = JSON.stringify([
                    row.user_redbark_id,
                    row.name.toLocaleLowerCase("en-AU"),
                ]);
                if (!categoriesByName.has(nameKey))
                    categoriesByName.set(nameKey, appearance);
            }
        });
    }
    for (const ids of lookupBatches(
        rows.flatMap((row) => (row.merchant_id ? [row.merchant_id] : [])),
    )) {
        lookups.push(async () => {
            const result = await db
                .from("merchant")
                .select("id,identity")
                .in("id", ids)
                .limit(ids.length)
                .abortSignal(timeout());
            for (const row of checked(result, "merchants") ?? []) {
                const brand = merchantBrand(row.identity);
                if (brand) merchantBrands.set(row.id, brand);
            }
        });
    }
    // Share one concurrency budget across all enrichment families, including empty lists.
    for (let offset = 0; offset < lookups.length; offset += LOOKUP_CONCURRENCY)
        await Promise.all(
            lookups
                .slice(offset, offset + LOOKUP_CONCURRENCY)
                .map((lookup) => lookup()),
        );
    const accounts = new Map(
        ctx.transferAccounts.map((row) => [
            JSON.stringify([row.connectionId, row.id]),
            row,
        ]),
    );
    return rows.map((row) => {
        const annotation = annotations.get(
            JSON.stringify([row.user_redbark_id, row.account_id, row.id]),
        );
        const bank = categories.get(
            JSON.stringify([row.user_redbark_id, row.category_id]),
        );
        const named = (name: string) =>
            ctx.categories.find(
                (category) =>
                    category.name.toLocaleLowerCase("en-AU") ===
                    name.toLocaleLowerCase("en-AU"),
            ) ??
            categoriesByName.get(
                JSON.stringify([
                    row.user_redbark_id,
                    name.toLocaleLowerCase("en-AU"),
                ]),
            );
        const category = annotation?.category ?? bank?.name ?? "Uncategorised";
        const appearance = annotation ? named(category) : bank;
        const shaped = applyRules(
            {
                id: row.id,
                connectionId: row.user_redbark_id,
                accountId: row.account_id,
                links: { account: recordLink("account", row.account_id) },
                href: transactionHref({
                    id: row.id,
                    connectionId: row.user_redbark_id,
                    accountId: row.account_id,
                }),
                accountName:
                    accounts.get(
                        JSON.stringify([row.user_redbark_id, row.account_id]),
                    )?.name ?? "Archived account",
                accountLogo:
                    accounts.get(
                        JSON.stringify([row.user_redbark_id, row.account_id]),
                    )?.logo ?? null,
                date: row.date,
                description: row.description ?? "",
                merchant:
                    (row.merchant_id
                        ? merchantBrands.get(row.merchant_id)
                        : null) ??
                    row.merchant_name ??
                    "",
                merchantId: row.merchant_id,
                amount: fromMinorUnits(row.amount, row.currency),
                currency: row.currency?.toUpperCase() ?? "XXX",
                status: row.status ?? "unknown",
                category,
                categoryColour: appearance?.colour ?? null,
                categoryIcon: appearance?.icon ?? null,
                note: annotation?.note ?? "",
                isTransfer:
                    annotation?.is_transfer ??
                    /transfer/i.test(bank?.name ?? ""),
                categorisedBy: annotation ? "you" : "bank",
            },
            ctx.rules,
        );
        if (shaped.categorisedBy !== "rule") return shaped;
        const ruleAppearance = named(shaped.category);
        return {
            ...shaped,
            categoryColour: ruleAppearance?.colour ?? null,
            categoryIcon: ruleAppearance?.icon ?? null,
        };
    });
}
function feedQuery(
    db: Database,
    ctx: Awaited<ReturnType<typeof context>>,
    filters: TransactionSelection,
) {
    let query = db
        .from("redbark_transaction")
        .select(`${selection},search_merchant:merchant()`, { count: "exact" })
        .in("user_redbark_id", ctx.connections)
        .in(
            "account_id",
            ctx.accounts.map((row) => row.id),
        )
        .is("deleted_at", null);
    const accounts = selectedAccounts(filters);
    if (filters.direction === "income") query = query.gt("amount", 0);
    if (filters.direction === "expense") query = query.lt("amount", 0);
    if (accounts.length) query = query.in("account_id", accounts);
    // Widen the text query for zoned provider timestamps, then compare precisely below.
    if (filters.from)
        query = query.gte("date", shiftFilterDay(filterDay(filters.from), -1));
    if (filters.to)
        query = query.lt("date", shiftFilterDay(filterDay(filters.to), 2));
    if (filters.search) {
        const { pattern, filter } = transactionSearch(filters.search);
        query = query
            .ilike("search_merchant.identity->>brand", pattern)
            .or(filter);
    }
    query = query
        .order("date", { ascending: false, nullsFirst: false })
        .order("user_redbark_id")
        .order("account_id")
        .order("id");
    return query;
}

/** Complete bounded scans are needed for effective categories and precise mixed-format dates. */
async function matchingTransactions(
    db: Database,
    user: string,
    ctx: Awaited<ReturnType<typeof context>>,
    filters: TransactionSelection,
    signal?: AbortSignal,
) {
    const query = feedQuery(db, ctx, filters);
    const rows = await collectRows((from, to) =>
        query.range(from, to).abortSignal(queryTimeout(signal)),
    );
    signal?.throwIfAborted();
    const transactions = await shape(
        db,
        user,
        rows.filter((row) => matchesTransactionDate(row.date, filters)),
        ctx,
    );
    return transactions.filter((row) =>
        matchesTransactionCategory(row.category, filters),
    );
}

/** Export the whole owned selection, independent of pagination; never silently truncate. */
export async function exportTransactions(
    user: string,
    filters: TransactionSelection,
    signal?: AbortSignal,
): Promise<Transaction[]> {
    const db = await createSupabaseServiceClient();
    const ctx = await context(db, user);
    if (!ctx.connections.length || !ctx.accounts.length) return [];
    return matchingTransactions(db, user, ctx, filters, signal);
}

async function presentFeed(
    db: Database,
    userId: string,
    rows: TransactionFeedRow[],
    ctx: Awaited<ReturnType<typeof context>>,
) {
    const shaped = await shape(db, userId, rows, ctx);
    const accounts = new Map(
        ctx.transferAccounts.map((account) => [
            JSON.stringify([account.connectionId, account.id]),
            account,
        ]),
    );
    const counterparts = new Map<string, TransferAccount>();
    const transactions = shaped.map((transaction, index): Transaction => {
        const row = rows[index];
        const account = accounts.get(
            JSON.stringify([
                row.presentation_transfer_connection_id,
                row.presentation_transfer_account_id,
            ]),
        );
        if (account) counterparts.set(transactionKey(transaction), account);
        if (!row.transfer_counterpart_id) return transaction;
        return {
            ...transaction,
            transfer: {
                direction:
                    (transaction.amount ?? 0) < 0 ? "outgoing" : "incoming",
                counterpartId: row.transfer_counterpart_id,
            },
        };
    });
    return presentTransactions(
        db,
        userId,
        transactions,
        ctx.transferAccounts,
        counterparts,
    );
}

/** Reads the owned, synchronised cache only. No provider request occurs here. */
export async function readTransactions(
    userId: string,
    filters: TransactionSelection & { page: number; limit?: number },
    signal?: AbortSignal,
): Promise<TransactionState> {
    const db = await createSupabaseServiceClient();
    const ctx = await context(db, userId);
    const limit = filters.limit ?? 50;
    const empty = {
        transactions: [],
        rules: ctx.rules,
        categories: ctx.categories,
        accounts: ctx.accounts,
        page: filters.page,
        limit,
        total: 0,
        totalEntries: 0,
    };
    if (!ctx.connections.length || !ctx.accounts.length) return empty;
    const matching =
        filters.categories?.length || filters.from || filters.to
            ? await matchingTransactions(db, userId, ctx, filters, signal)
            : undefined;
    const result = await readTransactionFeed(
        db,
        userId,
        { ...filters, limit },
        matching,
        signal,
    );
    return {
        ...empty,
        page: result.page,
        transactions: await presentFeed(db, userId, result.rows, ctx),
        total: result.total,
        totalEntries: result.totalEntries,
    };
}

/** A direct review link resolves one owned provider identity, regardless of table filters. */
export async function readTransaction(
    userId: string,
    identity: { id: string; connectionId: string; accountId: string },
): Promise<{ transaction: Transaction; categories: TransactionCategory[] }> {
    const unavailable = () => {
        throw new DomainError(
            "This transaction is unavailable or no longer exists.",
            404,
        );
    };
    if (
        Object.values(identity).some(
            (value) => !value.trim() || value.length > 128,
        )
    )
        unavailable();
    const db = await createSupabaseServiceClient();
    const ctx = await context(db, userId);
    if (
        !ctx.transferAccounts.some(
            (account) =>
                account.id === identity.accountId &&
                account.connectionId === identity.connectionId,
        )
    )
        unavailable();
    const result = await readTransactionFeed(
        db,
        userId,
        { page: 1, limit: 1 },
        [identity],
    );
    if (!result.rows.length) return unavailable();
    const [transaction] = await presentFeed(db, userId, result.rows, ctx);
    return { transaction, categories: ctx.categories };
}
/** Limit scans to the latest 5,000 rows and disclose the sample boundary. */
export async function readSuggestions(
    userId: string,
): Promise<SuggestionState> {
    const state = await readRecurringCandidates(userId);
    return {
        ...state,
        suggestions: state.suggestions.map(
            ({ seedTransactions, ...suggestion }) => suggestion,
        ),
    };
}

async function readRecurringCandidates(
    userId: string,
): Promise<
    Omit<SuggestionState, "suggestions"> & {
        suggestions: RecurringSuggestionWithEvidence[];
    }
> {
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
    try {
        let suggestion: RecurringSuggestionWithEvidence | undefined;
        if (
            command.action === "recurring.accept" ||
            command.action === "recurring.dismiss"
        ) {
            const db = await createSupabaseServiceClient();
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
            suggestion = (
                await readRecurringCandidates(userId)
            ).suggestions.find((row) => row.key === command.key);
        }
        return await writeTransaction(userId, command, suggestion);
    } catch (error) {
        if (error instanceof WealthAccessError) throw error;
        if (error instanceof DomainError)
            throw new WealthAccessError(error.message, error.status);
        const code =
            error &&
            typeof error === "object" &&
            "code" in error &&
            typeof error.code === "string"
                ? error.code
                : undefined;
        reportWealthFailure("transactions_update", code);
        throw new WealthAccessError(
            "Your transaction update could not be completed. Please try again",
            503,
        );
    }
}
