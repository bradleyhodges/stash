import "server-only";

import { billMatchingRuleSchema } from "@repo/shared/budget-matching/schemas";
import {
    type BillMatchingAccount,
    type BillMatchingRule,
    type BillMatchingState,
    type BillMatchingStatus,
    billTransactionKey,
    type TransactionIdentity,
} from "@repo/shared/budget-matching/types";
import { recordLink } from "@repo/shared/records/links";
import type {
    Transaction,
    TransactionRule,
} from "@repo/shared/transactions/types";
import type { PendingQuery, Row, RowList } from "postgres";
import { receiptDate } from "../income/matching";
import { DomainError } from "../query";
import {
    inTransaction,
    type Transaction as SqlTransaction,
} from "../transaction";
import { applyRules } from "../transactions/classification";
import { resolveBankTransactionIdentities } from "../transactions/identity";
import { readRuleConditions } from "../transactions/rule-conditions";
import { currencyMinorUnitFactor } from "./currency";
import { transactionIdentityInput } from "./inputs";
import {
    allowsBillReceipts,
    compareBillTransactions,
    isBillCharge,
    isEligibleBillSeed,
    matchesBillConditions,
    transactionIdentity,
    usesBillTransfers,
} from "./matcher";

const CHARGE_PAGE_SIZE = 500;
const MILLISECONDS_PER_DAY = 86_400_000;
const MAX_MATCHING_RULE_ROWS = 200;
const MAX_CLASSIFIER_ROWS = 200;
const MAX_ATTRIBUTION_ROWS = 10_000;

interface StoredRule {
    id: string;
    source_key: string;
    name: string;
    enabled: boolean;
    currency: string;
    conditions: Record<string, unknown>;
    seed_transactions: unknown;
    source_name: string;
    source_issue: string | null;
}

type BillRuleSource = {
    rule: Omit<BillMatchingRule, "links" | "seedTransactions"> & {
        links: NonNullable<BillMatchingRule["links"]>;
        seedTransactions: (TransactionIdentity & {
            links: NonNullable<TransactionIdentity["links"]>;
        })[];
    };
    name: string;
    issue: string | null;
};

/** Management retains every owned rule, including rules whose source is no longer eligible. */
export const readBillRulesInTransaction = async (
    sql: SqlTransaction,
    user: string,
): Promise<BillRuleSource[]> => {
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
      from stash.budget_matching_rule r
      left join stash.budget b on r.source_key='budget:'||b.id and b."user"=${user}
      left join stash.liability l on r.source_key='liability:'||l.id and l."user"=${user}
      where r."user"=${user} order by r.id limit 201`;
    if (rows.length > MAX_MATCHING_RULE_ROWS)
        throw new DomainError("Reduce the number of bill matching rules", 422);

    return rows.map((row) => {
        // Add navigation links only on read so the persisted identities retain their original shape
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
};

/** Reads editable rules and reports unavailable or incompatible bill sources. */
export const readBillMatchingRules = async (
    user: string,
): Promise<BillMatchingState> => {
    return inTransaction(async (sql) => {
        const sources = await readBillRulesInTransaction(sql, user);
        const accounts = await sql<BillMatchingAccount[]>`
            select a.id, coalesce(a.nickname,a.name,'Bank account') as name,
                nullif(right(regexp_replace(a.account_number,'[^0-9]','','g'),4),'') as "lastFour",
                a.institution_logo as "institutionLogo"
            from stash.redbark_account a
            join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user"
            where a."user"=${user} and a.deleted_at is null
            order by name,a.id
        `;

        return {
            rules: sources.map((source) => source.rule),
            accounts,
            sourceIssues: Object.fromEntries(
                sources.flatMap((source) =>
                    source.issue ? [[source.rule.id, source.issue]] : [],
                ),
            ),
        };
    });
};

/** Explicit identities are bounded by the command schema, and always reread through ownership joins. */
export const readBillCharges = async (
    sql: SqlTransaction,
    user: string,
    selection: {
        identities: TransactionIdentity[];
        requireAll?: boolean;
        includeTransfers?: boolean;
    },
): Promise<Transaction[]> => {
    const classifiers = await readClassifiers(sql, user);
    const resolved = await resolveBankTransactionIdentities(
        sql,
        user,
        selection.identities,
    );
    const identities = [
        ...new Map(resolved.map((i) => [billTransactionKey(i), i])).values(),
    ];

    const rows: ChargeRow[] = [];
    for (
        let offset = 0;
        offset < identities.length;
        offset += CHARGE_PAGE_SIZE
    ) {
        const page = await readChargePage(sql, user, {
            identities: identities.slice(offset, offset + CHARGE_PAGE_SIZE),
        });
        rows.push(...page);
    }

    // A stale editor can send two references that now identify a single payment
    if (selection.requireAll && rows.length !== identities.length)
        throw new DomainError(
            "Choose available booked payments in one currency",
            400,
        );

    // Resolve both legs even when the caller only selected the outgoing transaction
    const days = selection.includeTransfers
        ? rows.flatMap((row) => receiptDate(row.date) ?? []).sort()
        : [];
    const transfers = days.length
        ? await readBillTransfers(
              sql,
              user,
              days[0],
              shiftDay(days[days.length - 1], 1),
          )
        : undefined;

    return rows.map((row) =>
        shapeCharge(row, classifiers, transfers?.destinations),
    );
};

/**
 * Streams eligible bill payments across the owner's imported history in calendar order.
 *
 * @param sql - The active transaction.
 * @param user - The owner of the bank records.
 * @param rules - The active rules that define the candidates.
 * @param signal - Cancels the scan between pages.
 * @param consume - The callback for each batch of ready payments in order.
 */
export const streamBillCharges = async (
    sql: SqlTransaction,
    user: string,
    rules: BillMatchingRule[],
    signal: AbortSignal,
    consume: (charges: Transaction[]) => Promise<void>,
): Promise<void> => {
    signal.throwIfAborted();
    const classifiers = await readClassifiers(sql, user);

    // Find both sides of a pair even if Stash imported them on different pages
    const transfers = rules.some(usesBillTransfers)
        ? await readBillTransfers(sql, user)
        : undefined;
    const explicitRules = new Map<string, BillMatchingRule[]>();

    // Explicit anchors qualify independently of the conditions for new automatic matches
    for (const rule of rules)
        for (const seed of rule.seedTransactions) {
            const key = billTransactionKey(seed);
            explicitRules.set(key, [...(explicitRules.get(key) ?? []), rule]);
        }

    let after: ChargeCursor | undefined;
    let pending: Transaction[] = [];

    /** Emits rows safe to order while retaining the calendar boundary for the next page. */
    const flush = async (before?: string): Promise<void> => {
        pending.sort(compareBillTransactions);
        const retained: Transaction[] = [];
        const ready: Transaction[] = [];
        for (const candidate of pending) {
            const { date } = candidate;
            if (before && date && date >= before) retained.push(candidate);
            else ready.push(candidate);
        }
        pending = retained;

        if (ready.length) await consume(ready);
    };

    while (true) {
        signal.throwIfAborted();
        const page = await readChargePage(sql, user, { rules, after });
        for (const raw of page) {
            const row = shapeCharge(raw, classifiers, transfers?.destinations);
            const key = billTransactionKey(transactionIdentity(row));

            // A confirmed pair is accounted for by its debit, including across sync pages
            if (transfers?.receipts.has(key)) continue;

            if (
                row.date &&
                (rules.some((rule) => matchesBillConditions(rule, row)) ||
                    explicitRules
                        .get(key)
                        ?.some((rule) => isEligibleBillSeed(rule, row)))
            )
                pending.push(row);
        }

        const last = page.at(-1);
        if (page.length < CHARGE_PAGE_SIZE || !last?.date) return flush();

        after = {
            date: last.date,
            connectionId: last.user_redbark_id,
            accountId: last.account_id,
            id: last.id,
        };

        const rawDay = receiptDate(last.date.slice(0, 10));

        // Zoned timestamps can move to a neighbouring Perth day after sorting
        if (rawDay) await flush(shiftDay(rawDay, -2));
    }
};

type BudgetAttribution = {
    budgetId: string;
    name: string;
    transaction: Transaction;
};

type BillMatchingProjection = {
    links: Map<string, BillMatchingRule>;
    statuses: Map<string, BillMatchingStatus>;
    sources: BillRuleSource[];
    assignments: Map<string, BudgetAttribution>;
    automaticPaymentDates: Map<string, string>;
};

type BillPaymentWindow = {
    fromBySource: ReadonlyMap<string, string>;
    through: string;
};

/** Reads saved automatic matches and current manual assignments in one snapshot. */
export const readBillMatchingProjection = async (
    user: string,
    from: string,
    to: string,
    transaction?: SqlTransaction,
    paymentWindow?: BillPaymentWindow,
): Promise<BillMatchingProjection> => {
    if (transaction)
        return readBillMatchingProjectionInTransaction(
            transaction,
            user,
            from,
            to,
            paymentWindow,
        );

    return inTransaction(
        (sql) =>
            readBillMatchingProjectionInTransaction(
                sql,
                user,
                from,
                to,
                paymentWindow,
            ),
        "repeatable read",
    );
};

/** Combines recurring matches and explicit attributions inside the supplied snapshot. */
export const readBillMatchingProjectionInTransaction = async (
    sql: SqlTransaction,
    user: string,
    from: string,
    to: string,
    paymentWindow?: BillPaymentWindow,
): Promise<BillMatchingProjection> => {
    const sources = (await readBillRulesInTransaction(sql, user)).filter(
        (source) => source.issue === null,
    );
    const rules = sources.map((s) => s.rule).filter((r) => r.enabled);
    const links = new Map<string, BillMatchingRule>();
    const statuses = new Map<string, BillMatchingStatus>();
    const assignments = await readBudgetAttributions(sql, user, from, to);
    const automaticPaymentDates = new Map<string, string>();

    if (!rules.length && !assignments.size)
        return { links, statuses, sources, assignments, automaticPaymentDates };

    // Include earlier payments for active budget rules without expanding the displayed totals
    const paymentStarts = new Map<string, string>();
    if (paymentWindow) {
        for (const rule of rules) {
            const start = paymentWindow.fromBySource.get(rule.sourceKey);
            if (start && start <= paymentWindow.through)
                paymentStarts.set(rule.sourceKey, start);
        }
    }

    const earliest = [from, ...paymentStarts.values()].sort()[0];
    const ruleById = new Map(rules.map((rule) => [rule.id, rule]));
    for (const rule of rules)
        statuses.set(rule.sourceKey, {
            status: "not_paid",
            ruleId: rule.id,
            transactionCount: 0,
            amount: 0,
            lastPaidDate: null,
        });

    const payments = rules.length
        ? await readStoredBillPayments(sql, user, earliest, to)
        : [];
    for (const payment of payments) {
        const key = billTransactionKey(payment);
        const rule = ruleById.get(payment.ruleId);
        if (!rule || assignments.has(key)) continue;

        // Only automatic payments through the plan date can advance a schedule
        const paymentStart = paymentStarts.get(rule.sourceKey);
        if (
            paymentWindow &&
            paymentStart &&
            payment.date >= paymentStart &&
            payment.date <= paymentWindow.through
        )
            automaticPaymentDates.set(rule.sourceKey, payment.date);

        if (payment.date < from) continue;
        const status = statuses.get(rule.sourceKey);
        if (!status) continue;

        links.set(key, rule);
        status.status = "paid";
        status.transactionCount++;
        status.amount =
            Math.round((status.amount + payment.amount) * 100) / 100;
        status.lastPaidDate = payment.date;
    }

    // Count a manually assigned expense against its chosen budget once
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

    return { links, statuses, sources, assignments, automaticPaymentDates };
};

type StoredBillPayment = TransactionIdentity & {
    ruleId: string;
    date: string;
    amount: number;
};

/** Reads job results for active bank records and gives live manual assignments precedence. */
const readStoredBillPayments = async (
    sql: SqlTransaction,
    user: string,
    from: string,
    to: string,
): Promise<StoredBillPayment[]> =>
    sql<StoredBillPayment[]>`
        select t.user_redbark_id as "connectionId", t.account_id as "accountId",
            t.id as "transactionId", p.rule_id as "ruleId", p.paid_on as date, p.amount::float8 as amount
        from stash.bill_payment_match p
        join stash.redbark_transaction t on t.id=p.transaction_id and t.deleted_at is null
        join stash.redbark_account a on a.id=t.account_id and a.user_redbark_id=t.user_redbark_id
            and a."user"=p."user" and a.deleted_at is null
        join stash.user_redbark u on u.id=t.user_redbark_id and u."user"=p."user"
        where p."user"=${user} and p.paid_on>=${from} and p.paid_on<${to}
            and lower(t.status) in ('posted','booked')
            and not exists (
                select 1 from stash.transaction_annotation n
                join stash.budget b on b.id=n.budget_id and b."user"=n."user"
                    and b.deleted_at is null and b.direction='expense' and upper(b.currency)=upper(t.currency)
                where n."user"=p."user" and n.user_redbark_id=t.user_redbark_id
                    and n.account_id=t.account_id and n.transaction_id=t.id
                    and not n.is_transfer and t.amount<0
            )
        order by p.paid_on, p.transaction_id
    `;

interface ChargeRow {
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
}
/** Converts cached minor units without guessing the scale of an unknown currency. */
const majorUnits = (
    amount: number | string | null,
    currency: string | null,
): number | null => {
    const value = amount === null ? null : Number(amount);
    const factor = currencyMinorUnitFactor(currency);
    if (value === null || !Number.isSafeInteger(value) || factor === undefined)
        return null;

    return value / factor;
};

const shiftDay = (date: string, days: number): string =>
    new Date(Date.parse(date) + days * MILLISECONDS_PER_DAY)
        .toISOString()
        .slice(0, 10);

interface ChargeCursor {
    date: string;
    connectionId: string;
    accountId: string;
    id: string;
}

type ChargeSelection =
    | { identities: TransactionIdentity[] }
    | {
          rules: BillMatchingRule[];
          after?: ChargeCursor;
      };

/** Reads the owner's transaction classification rules in precedence order. */
const readClassifiers = async (
    sql: SqlTransaction,
    user: string,
): Promise<TransactionRule[]> => {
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
    >`select id,name,pattern,conditions,category,direction,is_transfer,enabled from stash.transaction_rule where "user"=${user} order by created_at,id limit 201`;
    if (rules.length > MAX_CLASSIFIER_ROWS)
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
};

/** Coarse SQL predicates cannot exclude a true match; text normalisation remains in the shared matcher. */
const candidatePredicate = (
    sql: SqlTransaction,
    rules: BillMatchingRule[],
): PendingQuery<Row[]> => {
    const clauses = rules.map((rule) => {
        const factor = currencyMinorUnitFactor(rule.currency) ?? 100;
        const seeds = rule.seedTransactions.map(transactionIdentityInput);

        // Narrow automatic candidates while preserving the explicitly linked history
        const merchant =
            rule.merchantId && !rule.merchantName && !rule.merchantNames?.length
                ? sql`and t.merchant_id::text=${rule.merchantId}`
                : sql``;
        const receiptAccounts = allowsBillReceipts(rule)
            ? rule.toAccountIds
            : undefined;
        const magnitude = receiptAccounts ? sql`abs(t.amount)` : sql`-t.amount`;
        const amount =
            rule.amount === null
                ? sql``
                : sql`and ${magnitude} between
                    ${Math.floor((rule.amount - rule.amountTolerance) * factor - 1e-6)}
                    and ${Math.ceil((rule.amount + rule.amountTolerance) * factor + 1e-6)}`;
        const account = rule.fromAccountIds?.length
            ? sql`and t.account_id=any(${rule.fromAccountIds}::text[])`
            : sql``;
        const debit = sql`(t.amount<0 ${account})`;
        const direction = receiptAccounts
            ? sql`(${debit} or (t.amount>0 and t.account_id=any(${receiptAccounts}::text[])))`
            : debit;

        return sql`(
            (upper(t.currency)=${rule.currency} and ${direction} ${merchant} ${amount})
            or (t.amount<0 and (t.user_redbark_id::text,t.account_id,t.id) in (
                select value->>'connectionId',value->>'accountId',value->>'transactionId'
                from jsonb_array_elements(${sql.json(seeds)}::jsonb)
            ))
        )`;
    });

    return clauses.reduce(
        (left, right) => sql`${left} or ${right}`,
        sql`false`,
    );
};

/** Reads one stable page of owned, booked candidates by identity or rule scope. */
const readChargePage = async (
    sql: SqlTransaction,
    user: string,
    selection: ChargeSelection,
): Promise<RowList<ChargeRow[]>> => {
    const after = "after" in selection ? selection.after : undefined;
    const outgoingOnly =
        "identities" in selection || !selection.rules.some(allowsBillReceipts);
    const predicate =
        "identities" in selection
            ? sql`(t.user_redbark_id::text,t.account_id,t.id) in (select value->>'connectionId',value->>'accountId',value->>'transactionId' from jsonb_array_elements(${sql.json(selection.identities.map(transactionIdentityInput))}::jsonb))`
            : sql`t.date is not null and (${candidatePredicate(sql, selection.rules)})`;

    return sql<ChargeRow[]>`
        select t.id,t.user_redbark_id,t.account_id,t.date,t.description,
            coalesce(nullif(m.identity->>'brand',''),t.merchant_name) as merchant_name,
            t.merchant_id,t.amount,t.currency,t.status,
            coalesce(a.nickname,a.name,'Account') as account_name,a.institution_logo as account_logo,
            coalesce(n.category,local.name,c.name,'Uncategorised') as category,coalesce(n.note,'') as note,
            n.transaction_id is not null as manual,
            coalesce(n.is_transfer,c.name ilike '%transfer%',false) as is_transfer
        from stash.redbark_transaction t
        join stash.user_redbark u on u.id=t.user_redbark_id and u."user"=${user}
        join stash.redbark_account a on a.user_redbark_id=t.user_redbark_id
            and a.id=t.account_id and a."user"=${user} and a.deleted_at is null
        left join stash.transaction_annotation n on n."user"=${user}
            and n.user_redbark_id=t.user_redbark_id and n.account_id=t.account_id and n.transaction_id=t.id
        left join stash.redbark_category c on c.user_redbark_id=t.user_redbark_id
            and c.id=t.category_id and c.deleted_at is null
        left join stash.category local on local.id=c.stash_category_id and local."user"=u."user" and local.parent_id is not null
        left join stash.merchant m on m.id=t.merchant_id
        where t.deleted_at is null and lower(t.status) in ('posted','booked')
            ${outgoingOnly ? sql`and t.amount<0` : sql``}
            and ${predicate}
            ${after ? sql`and (t.date,t.user_redbark_id,t.account_id,t.id)>(${after.date},${after.connectionId},${after.accountId},${after.id})` : sql``}
        order by t.date,t.user_redbark_id,t.account_id,t.id
        limit ${CHARGE_PAGE_SIZE}
    `;
};

type BillTransfers = {
    destinations: Map<string, string>;
    receipts: Set<string>;
};

/**
 * Resolves both identities of confirmed transfers with debits in the matching window.
 *
 * @param sql - The active database transaction.
 * @param user - The owner of both accounts in every returned transfer.
 * @param from - The first Perth calendar date to include, if bounded.
 * @param to - The first Perth calendar date to exclude, if bounded.
 *
 * @returns Destination accounts by debit identity and the receipt identities they cover.
 */
const readBillTransfers = async (
    sql: SqlTransaction,
    user: string,
    from?: string,
    to?: string,
): Promise<BillTransfers> => {
    const pairs = await sql<
        (TransactionIdentity & {
            destinationId: string;
            receiptConnectionId: string;
            receiptId: string;
        })[]
    >`
        select out_connection as "connectionId", out_account as "accountId",
            out_id as "transactionId", in_account as "destinationId",
            in_connection as "receiptConnectionId", in_id as "receiptId"
        from stash.stash_transaction_transfer_pairs(${user},${from ?? null}::date,${to ?? null}::date)
    `;

    const destinations = new Map<string, string>();
    const receipts = new Set<string>();
    for (const pair of pairs) {
        destinations.set(billTransactionKey(pair), pair.destinationId);
        receipts.add(
            billTransactionKey({
                connectionId: pair.receiptConnectionId,
                accountId: pair.destinationId,
                transactionId: pair.receiptId,
            }),
        );
    }

    return { destinations, receipts };
};

/** Resolves bank DTO fields and applies the same classification as the transaction feed. */
const shapeCharge = (
    row: ChargeRow,
    classifiers: TransactionRule[],
    destinations?: ReadonlyMap<string, string>,
): Transaction => {
    const transferDestinationAccountId = destinations?.get(
        billTransactionKey({
            connectionId: row.user_redbark_id,
            accountId: row.account_id,
            transactionId: row.id,
        }),
    );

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
            ...(transferDestinationAccountId && {
                transferDestinationAccountId,
            }),
            categorisedBy: row.manual ? "you" : "bank",
        },
        classifiers,
    );
};

/** Explicit attribution wins over automatic matching, but still requires an owned, eligible expense. */
const readBudgetAttributions = async (
    sql: SqlTransaction,
    user: string,
    from: string,
    to: string,
): Promise<Map<string, BudgetAttribution>> => {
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
        from stash.transaction_annotation n
        join stash.budget b on b.id=n.budget_id and b."user"=${user} and b.deleted_at is null and b.direction='expense'
        join stash.redbark_transaction t on t.user_redbark_id=n.user_redbark_id and t.account_id=n.account_id and t.id=n.transaction_id and t.deleted_at is null and upper(t.currency)=upper(b.currency)
        where n."user"=${user} and t.date>=${shiftDay(from, -2)} and t.date<${shiftDay(to, 2)}
        order by n.user_redbark_id,n.account_id,n.transaction_id limit 10001`;
    if (rows.length > MAX_ATTRIBUTION_ROWS)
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
};
