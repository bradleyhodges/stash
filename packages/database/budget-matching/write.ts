import "server-only";

import {
    type BillMatchingCommand,
    billMatchingCommandSchema,
} from "@repo/shared/budget-matching/schemas";
import {
    type BillMatchingRule,
    type BillMatchingSuggestion,
    billTransactionKey,
} from "@repo/shared/budget-matching/types";
import type { Transaction as BankTransaction } from "@repo/shared/transactions/types";
import { DomainError } from "../query";
import {
    inTransaction,
    lockOwner,
    requireRow,
    type Transaction,
} from "../transaction";
import { resolveBankTransactionIdentities } from "../transactions/identity";
import { transactionIdentityInput } from "./inputs";
import {
    isBillPayment,
    isEligibleBillSeed,
    suggestBillConditions,
    usesBillTransfers,
} from "./matcher";
import { suggestBillPaymentPrefill } from "./prefill";
import { readBillCharges, readBillRulesInTransaction } from "./read";

const MAX_MATCHING_RULES = 200;
const MAX_UPDATES_PER_MINUTE = 60;

type BillMatchingMutation = { success: true; id: string };

type BillMatchingPayments = { transactions: BankTransaction[] };

type BillMatchingResult =
    | (BillMatchingPayments &
          Partial<
              Record<
                  keyof BillMatchingSuggestion | keyof BillMatchingMutation,
                  undefined
              >
          >)
    | (BillMatchingSuggestion &
          Partial<
              Record<
                  keyof BillMatchingPayments | keyof BillMatchingMutation,
                  undefined
              >
          >)
    | (BillMatchingMutation &
          Partial<
              Record<
                  keyof BillMatchingPayments | keyof BillMatchingSuggestion,
                  undefined
              >
          >);

/**
 * Handles a bill matching command using the caller's database transaction.
 *
 * @param sql - The active transaction.
 * @param user - The owner of the bills, rules and cached charges.
 * @param input - The read, suggestion or mutation command.
 *
 * @returns The selected charges, matching suggestion or mutation result.
 */
export const writeBillMatchingInTransaction = async (
    sql: Transaction,
    user: string,
    input: BillMatchingCommand,
): Promise<BillMatchingResult> => {
    const command = billMatchingCommandSchema.parse(input);
    if (command.action === "payments.read")
        return {
            transactions: await readBillCharges(sql, user, {
                identities: command.transactionIds,
                includeTransfers: true,
            }),
        };

    if (command.action === "suggest") {
        const rows = await readBillCharges(sql, user, {
            identities: command.transactionIds,
            includeTransfers: true,
        });
        if (
            rows.length !== command.transactionIds.length ||
            rows.some((r) => !isBillPayment(r)) ||
            new Set(rows.map((r) => r.currency)).size !== 1
        )
            throw new DomainError(
                "Choose available booked payments in one currency",
                400,
            );

        return {
            ...suggestBillConditions(rows),
            prefill: suggestBillPaymentPrefill(rows),
        };
    }

    // Only mutations take the owner's lock and consume a request key
    await lockOwner(sql, user);
    const body = sql.json(JSON.parse(JSON.stringify(command)));
    const [previous] = await sql<
        { matches: boolean; result: BillMatchingMutation }[]
    >`select command=${body} as matches,result from stash.wealth_request where "user"=${user} and request_id=${command.requestId}`;
    if (previous) {
        if (!previous.matches)
            throw new DomainError(
                "Request key was already used with different data",
            );

        return previous.result;
    }

    const [{ count }] = await sql<
        { count: number }[]
    >`select count(*)::int as count from stash.wealth_request where "user"=${user} and created_at>now()-interval '1 minute'`;
    if (count >= MAX_UPDATES_PER_MINUTE)
        throw new DomainError("Too many updates; try again in a minute", 429);
    let id: string;

    if (command.action === "rule.delete") {
        id = requireRow(
            await sql<
                { id: string }[]
            >`delete from stash.budget_matching_rule where id=${command.id} and "user"=${user} returning id`,
            "Rule is unavailable",
        ).id;
    } else {
        id = await saveBillRuleInTransaction(sql, user, command.rule);
    }

    const result: BillMatchingMutation = { success: true, id };
    await sql`insert into stash.wealth_request("user",request_id,command,result) values(${user},${command.requestId},${body},${sql.json(result)})`;

    return result;
};

/** Validates the API command before opening the transaction. */
export const writeBillMatching = async (
    user: string,
    input: unknown,
): Promise<BillMatchingResult> => {
    const parsed = billMatchingCommandSchema.safeParse(input);
    if (!parsed.success)
        throw new DomainError("Check the bill matching conditions", 400);

    return inTransaction((sql) =>
        writeBillMatchingInTransaction(sql, user, parsed.data),
    );
};

/** The caller holds the owner lock and owns the surrounding atomic transaction. */
export const saveBillRuleInTransaction = async (
    sql: Transaction,
    user: string,
    rule: BillMatchingRule,
): Promise<string> => {
    // An editor opened before the import can submit one or both old references
    const resolved = await resolveBankTransactionIdentities(
        sql,
        user,
        rule.seedTransactions,
    );
    const identities = [
        ...new Map(
            resolved.map((seed) => [billTransactionKey(seed), seed]),
        ).values(),
    ];
    if (identities.length) {
        // A charge explicitly linked to another bill remains reserved for that bill
        const selected = new Set(identities.map(billTransactionKey));
        const rules = await readBillRulesInTransaction(sql, user);
        if (
            rules.some(
                ({ rule: existing }) =>
                    existing.id !== rule.id &&
                    existing.seedTransactions.some((seed) =>
                        selected.has(billTransactionKey(seed)),
                    ),
            )
        )
            throw new DomainError(
                "A selected transaction is already linked to another bill. Remove it from that bill first.",
                409,
            );
    }

    const [kind, sourceId] = rule.sourceKey.split(":");
    const [source] =
        kind === "budget"
            ? await sql<
                  { currency: string }[]
              >`select currency from stash.budget where id=${sourceId} and "user"=${user} and direction='expense' and deleted_at is null`
            : await sql<
                  { currency: string }[]
              >`select currency from stash.liability where id=${sourceId} and "user"=${user} and deleted_at is null`;
    if (!source || source.currency.toUpperCase() !== rule.currency)
        throw new DomainError(
            "Choose an available expense in the same currency",
        );

    // Enforce both ownership of the rule ID and uniqueness of the bill's rule
    const [existing] = await sql<
        { user: string }[]
    >`select "user" from stash.budget_matching_rule where id=${rule.id}`;
    if (existing && existing.user !== user)
        throw new DomainError("Rule is unavailable");
    const conflicts =
        await sql`select id from stash.budget_matching_rule where "user"=${user} and source_key=${rule.sourceKey} and id<>${rule.id}`;
    if (conflicts.length)
        throw new DomainError(
            "This item already has a matching rule. Reload it to edit the existing rule.",
        );

    if (!existing) {
        const [{ count }] = await sql<
            { count: number }[]
        >`select count(*)::int as count from stash.budget_matching_rule where "user"=${user}`;
        if (count >= MAX_MATCHING_RULES)
            throw new DomainError(
                "Remove a matching rule before adding another",
            );
    }

    // Account conditions can only reference tracked accounts owned by this user
    const accountIds = [
        ...new Set([
            ...(rule.fromAccountIds ?? []),
            ...(rule.toAccountIds ?? []),
        ]),
    ];
    if (accountIds.length) {
        const accounts = await sql<{ id: string }[]>`
            select a.id from stash.redbark_account a
            join stash.user_redbark u on u.id=a.user_redbark_id and u."user"=a."user"
            where a."user"=${user} and a.deleted_at is null and a.id=any(${accountIds}::text[])
        `;
        if (accounts.length !== accountIds.length)
            throw new DomainError("Choose available tracked accounts", 400);
    }

    // Revalidate every explicit identity against the current bank cache
    const includeTransfers = usesBillTransfers(rule);
    const seeds = identities.length
        ? await readBillCharges(sql, user, {
              identities,
              includeTransfers,
          })
        : [];
    if (
        seeds.length !== identities.length ||
        seeds.some((row) => !isEligibleBillSeed(rule, row))
    )
        throw new DomainError(
            includeTransfers
                ? "Selected payments must be booked payments in the bill's currency that fit the transfer conditions"
                : "Selected payments must be available booked expenses in the bill's currency, excluding transfers",
            400,
        );

    const {
        merchantId,
        merchantName,
        merchantNames = [],
        amount,
        amountTolerance,
        intervalDays,
        intervalToleranceDays,
        descriptionKeywords,
        transfersOnly,
        fromAccountIds,
        toAccountIds,
    } = rule;
    const conditions = sql.json({
        merchantId,
        merchantName,
        merchantNames,
        amount,
        amountTolerance,
        intervalDays,
        intervalToleranceDays,
        descriptionKeywords,
        transfersOnly,
        fromAccountIds,
        toAccountIds,
    });

    return requireRow(
        await sql<
            { id: string }[]
        >`insert into stash.budget_matching_rule ${sql({ id: rule.id, user, source_key: rule.sourceKey, name: rule.name, enabled: rule.enabled, currency: rule.currency, conditions, seed_transactions: sql.json(identities.map(transactionIdentityInput)) })} on conflict(id) do update set source_key=excluded.source_key,name=excluded.name,enabled=excluded.enabled,currency=excluded.currency,conditions=excluded.conditions,seed_transactions=excluded.seed_transactions,updated_at=now() where budget_matching_rule."user"=${user} returning id`,
        "Rule is unavailable",
    ).id;
};
