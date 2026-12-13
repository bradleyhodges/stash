import "server-only";

import { createHash } from "node:crypto";

import type { Database as DatabaseSchema } from "@repo/database";
import {
    type DatabaseClient,
    getDatabase,
} from "@repo/database/drizzle/client";
import {
    queryOne,
    queryRows,
    type SQL,
    sql,
} from "@repo/database/drizzle/query";
import {
    merchantInStash,
    recurring_decisionInStash,
    redbark_accountInStash,
    redbark_transactionInStash,
    transaction_annotationInStash,
    transaction_ruleInStash,
    user_redbarkInStash,
} from "@repo/database/drizzle/schema";
import {
    type MerchantDetails,
    merchantDetails,
} from "@repo/database/merchants/identity";
import { DomainError, queryTimeout } from "@repo/database/query";
import { transactionHref } from "@repo/database/records/transaction-links";
import { readTransactionCategoryCatalogue } from "@repo/database/transactions/categories";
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
import { recordHref, recordLink } from "@repo/shared/records/links";

import { reportWealthFailure, WealthAccessError } from "../wealth/server";
import { applyRules, detectRecurring } from "./automation";
import { runTransactionLookups } from "./lookup-batches";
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

type Database = DatabaseClient;
type TableRow<Name extends keyof DatabaseSchema["public"]["Tables"]> =
    DatabaseSchema["public"]["Tables"][Name]["Row"];
const timeout = () => AbortSignal.timeout(15_000);
async function checked<T>(query: Promise<T>, operation: string): Promise<T> {
    try {
        return await query;
    } catch (error) {
        reportWealthFailure(`transactions_${operation}`, error);
        throw new WealthAccessError(
            "Your transaction information could not be updated or loaded. Please try again",
            503,
        );
    }
}
async function context(db: Database, userId: string) {
    const [connections, accounts, ruleRows, catalogue] = await Promise.all([
        checked(
            queryRows<Pick<TableRow<"user_redbark">, "id">>(
                db,
                sql`select id from ${user_redbarkInStash} where "user" = ${userId} limit 100`,
                timeout(),
            ),
            "connections",
        ),
        checked(
            queryRows<
                Pick<
                    TableRow<"redbark_account">,
                    | "id"
                    | "name"
                    | "nickname"
                    | "user_redbark_id"
                    | "account_number"
                    | "institution_logo"
                >
            >(
                db,
                sql`select id, name, nickname, user_redbark_id, account_number, institution_logo from ${redbark_accountInStash} where "user" = ${userId} and deleted_at is null limit 1000`,
                timeout(),
            ),
            "accounts",
        ),
        checked(
            queryRows<TableRow<"transaction_rule">>(
                db,
                sql`select * from ${transaction_ruleInStash} where "user" = ${userId} order by created_at, id limit 201`,
                timeout(),
            ),
            "rules",
        ),
        readTransactionCategoryCatalogue(userId, db),
    ]);
    const rules: TransactionRule[] = ruleRows.map((row) => ({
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
    }));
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
        categories: catalogue.categories,
        categoryRows: catalogue.rows,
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

interface CategoryAppearance {
    name: string | null;
    colour: string | null;
    icon: string | null;
}

function present(value: string | null) {
    const trimmed = value?.trim();

    return trimmed ? trimmed : null;
}

const LOOKUP_IDS = 50;
const LOOKUP_BYTES = 6000;

/** Bound lookup batches to keep query parameters and enrichment work predictable. */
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
                Object.assign(
                    new Error("Lookup reference exceeds the request limit"),
                    { code: "reference_too_long" },
                ),
                { bytes: size, limit: LOOKUP_BYTES },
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
        Pick<
            DatabaseSchema["public"]["Tables"]["transaction_annotation"]["Row"],
            | "transaction_id"
            | "user_redbark_id"
            | "account_id"
            | "category"
            | "note"
            | "budget_id"
            | "is_transfer"
        >
    >();
    const categories = new Map<string, CategoryAppearance>();
    const categoriesByName = new Map<string, CategoryAppearance>();
    const merchants = new Map<string, MerchantDetails>();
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
                const result = await checked(
                    queryRows<
                        Pick<
                            TableRow<"transaction_annotation">,
                            | "transaction_id"
                            | "user_redbark_id"
                            | "account_id"
                            | "category"
                            | "note"
                            | "budget_id"
                            | "is_transfer"
                        >
                    >(
                        db,
                        sql`
                    select transaction_id, user_redbark_id, account_id, category, note, budget_id, is_transfer
                    from ${transaction_annotationInStash} where "user" = ${userId}
                    and user_redbark_id = ${group.connection} and account_id = ${group.account}
                    and transaction_id in (${sql.join(
                        ids.map((id) => sql`${id}`),
                        sql`, `,
                    )}) limit ${ids.length}
                `,
                        timeout(),
                    ),
                    "annotations",
                );
                for (const row of result)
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
    for (const row of ctx.categoryRows) {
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
    for (const ids of lookupBatches(
        rows.flatMap((row) => (row.merchant_id ? [row.merchant_id] : [])),
    )) {
        lookups.push(async () => {
            const result = await checked(
                queryRows<Pick<TableRow<"merchant">, "id" | "identity">>(
                    db,
                    sql`
                select id, identity from ${merchantInStash}
                where id in (${sql.join(
                    ids.map((id) => sql`${id}`),
                    sql`, `,
                )}) limit ${ids.length}
            `,
                    timeout(),
                ),
                "merchants",
            );
            for (const row of result) {
                const details = merchantDetails(row.identity);
                if (details) merchants.set(row.id, details);
            }
        });
    }
    await runTransactionLookups(lookups);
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
                        ? merchants.get(row.merchant_id)?.brand
                        : null) ??
                    row.merchant_name ??
                    "",
                merchantId: row.merchant_id,
                merchantDetails: row.merchant_id
                    ? (merchants.get(row.merchant_id) ?? null)
                    : null,
                amount: fromMinorUnits(row.amount, row.currency),
                currency: row.currency?.toUpperCase() ?? "XXX",
                status: row.status ?? "unknown",
                category,
                categoryColour: appearance?.colour ?? null,
                categoryIcon: appearance?.icon ?? null,
                note: annotation?.note ?? "",
                budgetItemId: annotation?.budget_id ?? null,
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
    ctx: Awaited<ReturnType<typeof context>>,
    filters: TransactionSelection,
) {
    const conditions = [
        sql`t.user_redbark_id in (${sql.join(
            ctx.connections.map((id) => sql`${id}`),
            sql`, `,
        )})`,
        // Match the complete owned account identity, not independently selected connection/account IDs.
        sql`(${sql.join(
            ctx.transferAccounts.map(
                (account) =>
                    sql`(t.user_redbark_id = ${account.connectionId} and t.account_id = ${account.id})`,
            ),
            sql` or `,
        )})`,
        sql`t.deleted_at is null`,
    ];
    const accounts = selectedAccounts(filters);
    if (filters.direction === "income") conditions.push(sql`t.amount > 0`);
    if (filters.direction === "expense") conditions.push(sql`t.amount < 0`);
    if (accounts.length)
        conditions.push(
            sql`t.account_id in (${sql.join(
                accounts.map((id) => sql`${id}`),
                sql`, `,
            )})`,
        );
    if (filters.from)
        conditions.push(
            sql`t.date >= ${shiftFilterDay(filterDay(filters.from), -1)}`,
        );
    if (filters.to)
        conditions.push(
            sql`t.date < ${shiftFilterDay(filterDay(filters.to), 2)}`,
        );
    if (filters.search) {
        const { pattern } = transactionSearch(filters.search);
        conditions.push(sql`(t.description ilike ${pattern} or t.merchant_name ilike ${pattern} or t.reference ilike ${pattern}
            or exists (select 1 from ${merchantInStash} m where m.id = t.merchant_id and m.identity->>'brand' ilike ${pattern}))`);
    }

    return sql`from ${redbark_transactionInStash} t where ${sql.join(conditions, sql` and `)}`;
}

/** Keep large scans bounded while retaining explicit numeric DTO conversion. */
const feedProjection = sql`t.id, t.user_redbark_id, t.account_id, t.date, t.description, t.merchant_name,
    t.merchant_id, t.amount::double precision as amount, t.currency, t.status, t.category_id`;
async function scanRows<T extends Record<string, unknown>>(
    db: Database,
    ctx: Awaited<ReturnType<typeof context>>,
    filters: TransactionSelection,
    projection: SQL,
    signal?: AbortSignal,
) {
    const rows: T[] = [];
    for (let offset = 0; offset <= 10000; offset += 500) {
        const page = await queryRows<T>(
            db,
            sql`
            select ${projection}
            ${feedQuery(ctx, filters)}
            order by t.date desc nulls last, t.user_redbark_id, t.account_id, t.id
            limit 500 offset ${offset}
        `,
            queryTimeout(signal),
        );
        rows.push(...page);
        if (rows.length > 10000)
            throw new DomainError(
                "Too many records for this view. Narrow the date range or archive old records",
                422,
            );
        if (page.length < 500) return rows;
    }

    return rows;
}

/** Complete bounded scans are needed for effective categories and precise mixed-format dates. */
async function matchingTransactions(
    db: Database,
    user: string,
    ctx: Awaited<ReturnType<typeof context>>,
    filters: TransactionSelection,
    signal?: AbortSignal,
) {
    const rows = await scanRows<FeedRow>(
        db,
        ctx,
        filters,
        feedProjection,
        signal,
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

/** Date filtering needs identities, not presentation data for every matching transaction. */
async function matchingDateIdentities(
    db: Database,
    ctx: Awaited<ReturnType<typeof context>>,
    filters: TransactionSelection,
    signal?: AbortSignal,
) {
    const rows = await scanRows<
        Pick<FeedRow, "id" | "user_redbark_id" | "account_id" | "date">
    >(
        db,
        ctx,
        filters,
        sql`t.id, t.user_redbark_id, t.account_id, t.date`,
        signal,
    );
    signal?.throwIfAborted();

    return rows
        .filter((row) => matchesTransactionDate(row.date, filters))
        .map((row) => ({
            id: row.id,
            connectionId: row.user_redbark_id,
            accountId: row.account_id,
        }));
}

/** Export the whole owned selection, independent of pagination; never silently truncate. */
export async function exportTransactions(
    user: string,
    filters: TransactionSelection,
    signal?: AbortSignal,
): Promise<Transaction[]> {
    const db = getDatabase();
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
        const key = transactionKey(transaction);
        const account = accounts.get(
            JSON.stringify([
                row.presentation_transfer_connection_id,
                row.presentation_transfer_account_id,
            ]),
        );
        if (account) counterparts.set(key, account);

        // Scope each fragment to its connection and account without hashing on every render.
        const digest = createHash("sha512")
            .update(`stash:transaction-row:v2\0${key}`)
            .digest()
            .subarray(0, 32)
            .toString("base64url");
        return {
            ...transaction,
            anchorId: `transaction-${digest}`,
            ...(account &&
                transaction.amount !== null &&
                transaction.amount < 0 && {
                    transferDestinationAccountId: account.id,
                }),
            ...(row.transfer_counterpart_id && {
                transfer: {
                    direction:
                        (transaction.amount ?? 0) < 0 ? "outgoing" : "incoming",
                    counterpartId: row.transfer_counterpart_id,
                },
            }),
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
    const db = getDatabase();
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
    const matching = filters.categories?.length
        ? await matchingTransactions(db, userId, ctx, filters, signal)
        : filters.from || filters.to
          ? await matchingDateIdentities(db, ctx, filters, signal)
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

/**
 * Open a review link using the owned transaction identity that survived bank reconciliation.
 *
 * @param userId - The transaction owner.
 * @param identity - The connection, account and transaction from the link.
 *
 * @returns The current review record and its category options.
 */
export const readTransaction = async (
    userId: string,
    identity: { id: string; connectionId: string; accountId: string },
): Promise<{ transaction: Transaction; categories: TransactionCategory[] }> => {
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
    const db = getDatabase();

    // Retired account links resolve only if their surviving transaction belongs to this user
    const current = await queryOne<{
        id: string;
        connectionId: string;
        accountId: string;
    }>(
        db,
        sql`select transaction_id as id, connection_id as "connectionId", account_id as "accountId"
            from stash.resolve_bank_transaction(${userId},${identity.connectionId},${identity.accountId},${identity.id})`,
    );
    if (!current) return unavailable();

    const ctx = await context(db, userId);
    const result = await readTransactionFeed(
        db,
        userId,
        { page: 1, limit: 1 },
        [current],
    );
    if (!result.rows.length) return unavailable();
    const [transaction] = await presentFeed(db, userId, result.rows, ctx);

    return { transaction, categories: ctx.categories };
};
/** Limit scans to the latest 5,000 rows and disclose the sample boundary. */
export const readSuggestions = async (
    userId: string,
): Promise<SuggestionState> => {
    const { suggestions, ...scan } = await readRecurringCandidates(userId);
    const decided = await readRecurringDecisions(userId, suggestions);

    return {
        ...scan,
        suggestions: suggestions
            .filter(
                (row) => !decided.has(row.key) && !decided.has(row.legacyKey),
            )
            .map(
                ({
                    seedTransactions,
                    incomeSeedVersions,
                    legacyKey,
                    ...suggestion
                }) => suggestion,
            ),
    };
};

type RecurringCandidate = RecurringSuggestionWithEvidence & {
    legacyKey: string;
};

/** Recalculate candidate evidence from owned transactions and derive both decision identities. */
const readRecurringCandidates = async (
    userId: string,
): Promise<
    Omit<SuggestionState, "suggestions"> & {
        suggestions: RecurringCandidate[];
    }
> => {
    const db = getDatabase();
    const ctx = await context(db, userId);
    if (!ctx.connections.length || !ctx.accounts.length)
        return { suggestions: [], sampleSize: 0, limited: false };
    const transactions: Transaction[] = [];
    const seedVersions = new Map<string, string>();
    let limited = false;
    for (let page = 0; page < 10; page++) {
        const rows = await checked(
            queryRows<FeedRow & { evidence_version: string }>(
                db,
                sql`
            select t.id, t.user_redbark_id, t.account_id, t.date, t.description, t.merchant_name,
                t.merchant_id, t.amount::double precision as amount, t.currency, t.status, t.category_id,
                t.xmin::text as evidence_version
            ${feedQuery(ctx, {})} and t.status = 'posted'
            order by t.date desc, t.id limit 500 offset ${page * 500}
        `,
                timeout(),
            ),
            "recurring",
        );
        for (const row of rows)
            seedVersions.set(
                transactionKey({
                    id: row.id,
                    connectionId: row.user_redbark_id,
                    accountId: row.account_id,
                }),
                row.evidence_version,
            );
        transactions.push(...(await shape(db, userId, rows, ctx)));
        if (rows.length < 500) break;
        if (page === 9) limited = true;
    }
    const suggestions = detectRecurring(
        transactions,
        new Date().toISOString().slice(0, 10),
    ).map((row) => ({
        ...row,
        key: createHash("sha512").update(row.key).digest("hex"),
        legacyKey: createHash("sha256").update(row.key).digest("hex"),
        ...(row.direction === "income"
            ? {
                  incomeSeedVersions: row.seedTransactions.map(
                      ({ connectionId, accountId, transactionId }) =>
                          seedVersions.get(
                              transactionKey({
                                  id: transactionId,
                                  connectionId,
                                  accountId,
                              }),
                          ) ?? "",
                  ),
              }
            : {}),
    }));

    return { suggestions, sampleSize: transactions.length, limited };
};

/** Look up saved decisions under both digest lengths without recomputing historical records. */
const readRecurringDecisions = async (
    userId: string,
    candidates: RecurringCandidate[],
): Promise<Set<string>> => {
    const db = getDatabase();
    const decided = new Set<string>();
    const decisionLookups: (() => Promise<void>)[] = [];
    // Query two digests per candidate within the existing 100-parameter batches.
    for (let offset = 0; offset < candidates.length; offset += 50) {
        const keys = candidates
            .slice(offset, offset + 50)
            .flatMap((row) => [row.key, row.legacyKey]);
        decisionLookups.push(async () => {
            const rows = await checked(
                queryRows<{ group_key: string }>(
                    db,
                    sql`
                select group_key from ${recurring_decisionInStash} where "user" = ${userId}
                and group_key in (${sql.join(
                    keys.map((key) => sql`${key}`),
                    sql`, `,
                )})
            `,
                    timeout(),
                ),
                "decisions",
            );
            for (const row of rows) decided.add(row.group_key);
        });
    }
    await runTransactionLookups(decisionLookups);

    return decided;
};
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
            const db = getDatabase();
            const existing = await checked(
                queryOne<{ decision: string }>(
                    db,
                    sql`
                select decision from ${recurring_decisionInStash} where "user" = ${userId} and group_key = ${command.key} limit 1
            `,
                    timeout(),
                ),
                "decision_check",
            );
            if (existing) return { success: true };
            const { suggestions } = await readRecurringCandidates(userId);
            suggestion = suggestions.find(
                (row) =>
                    row.key === command.key || row.legacyKey === command.key,
            );
        }

        return await writeTransaction(userId, command, suggestion);
    } catch (error) {
        if (error instanceof WealthAccessError) throw error;
        if (error instanceof DomainError)
            throw new WealthAccessError(error.message, error.status);
        reportWealthFailure("transactions_update", error, {
            action: command.action,
        });
        throw new WealthAccessError(
            "Your transaction update could not be completed. Please try again",
            503,
        );
    }
}
