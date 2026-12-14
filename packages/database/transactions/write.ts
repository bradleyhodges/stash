import "server-only";

import { isBillCharge } from "../budget-matching/matcher";
import { readBillCharges } from "../budget-matching/read";
import { DomainError } from "../query";
import {
    inTransaction,
    lockOwner,
    requireRow,
    type Transaction,
} from "../transaction";
import { resolveBankTransactionIdentities } from "./identity";
import { createRecurringBudget } from "./recurring";
import { transactionCommand } from "./schemas";
import type {
    RecurringSuggestionWithEvidence,
    TransactionCommand,
} from "./types";

const MAX_TRANSACTION_RULES = 100;

type TransactionWriteResult = { success: true };

/**
 * Applies an annotation, rule edit or recurring decision under the owner's lock.
 *
 * @param sql - The active transaction.
 * @param user - The account that owns the edited records.
 * @param input - The validated mutation command.
 * @param suggestion - Optional recurring evidence derived from the owner's cached transactions.
 *
 * @returns Whether the command completed.
 */
export const writeTransactionInTransaction = async (
    sql: Transaction,
    user: string,
    input: TransactionCommand,
    suggestion?: RecurringSuggestionWithEvidence,
): Promise<TransactionWriteResult> => {
    const command = transactionCommand.parse(input);
    await lockOwner(sql, user);

    switch (command.action) {
        case "annotate": {
            const { connectionId, accountId, transactionId } = requireRow(
                await resolveBankTransactionIdentities(sql, user, [command]),
            );
            // Require the entire owned account and connection identity before editing an annotation
            requireRow(
                await sql`select t.id from stash.redbark_transaction t join stash.user_redbark u on u.id=t.user_redbark_id join stash.redbark_account a on a.id=t.account_id and a.user_redbark_id=t.user_redbark_id where u."user"=${user} and a."user"=${user} and a.deleted_at is null and t.user_redbark_id=${connectionId} and t.account_id=${accountId} and t.id=${transactionId} and t.deleted_at is null`,
                "Transaction is unavailable",
            );
            const [existing] = await sql<
                { category: string }[]
            >`select category from stash.transaction_annotation where "user"=${user} and user_redbark_id=${connectionId} and account_id=${accountId} and transaction_id=${transactionId}`;
            if (existing?.category !== command.category)
                await requireCategory(sql, user, command.category);

            // An explicit assignment must still point to an eligible expense in the same currency
            if (command.budgetItemId) {
                const [charge] = await readBillCharges(sql, user, {
                    identities: [
                        {
                            connectionId,
                            accountId,
                            transactionId,
                        },
                    ],
                });
                if (
                    !charge ||
                    !isBillCharge({ ...charge, isTransfer: command.isTransfer })
                )
                    throw new DomainError(
                        "Choose a booked expense that is not a transfer",
                        400,
                    );
                requireRow(
                    await sql`select id from stash.budget where id=${command.budgetItemId} and "user"=${user} and deleted_at is null and direction='expense' and upper(currency)=${charge.currency}`,
                    "Choose an available budget item in the transaction's currency",
                );
            }

            await sql`insert into stash.transaction_annotation ${sql({ user, user_redbark_id: connectionId, account_id: accountId, transaction_id: transactionId, category: command.category, note: command.note, is_transfer: command.isTransfer })} on conflict("user",user_redbark_id,account_id,transaction_id) do update set category=excluded.category,note=excluded.note,is_transfer=excluded.is_transfer,updated_at=now()`;

            // Omitted assignment data preserves the current link unless the edit marks it as a transfer
            if (command.budgetItemId !== undefined || command.isTransfer)
                await sql`update stash.transaction_annotation set budget_id=${command.isTransfer ? null : (command.budgetItemId ?? null)} where "user"=${user} and user_redbark_id=${connectionId} and account_id=${accountId} and transaction_id=${transactionId}`;
            break;
        }
        case "rule.save": {
            const r = command.rule;
            const [existing] = await sql<
                { user: string; category: string }[]
            >`select "user",category from stash.transaction_rule where id=${r.id}`;
            if (existing && existing.user !== user)
                throw new DomainError("Rule is unavailable");

            if (!existing) {
                const [{ count }] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from stash.transaction_rule where "user"=${user}`;
                if (count >= MAX_TRANSACTION_RULES)
                    throw new DomainError(
                        "Remove a transaction rule before adding another",
                    );
            }

            // Disabled rules may retain the retired category they already reference
            if (r.enabled || existing?.category !== r.category)
                await requireCategory(sql, user, r.category);

            // The conflict predicate also fences a concurrent insert by a different owner
            requireRow(
                await sql`insert into stash.transaction_rule ${sql({ id: r.id, user, name: r.name, pattern: r.pattern, conditions: sql.json(r.conditions), category: r.category, direction: r.direction, is_transfer: r.isTransfer, enabled: r.enabled })} on conflict(id) do update set name=excluded.name,pattern=excluded.pattern,conditions=excluded.conditions,category=excluded.category,direction=excluded.direction,is_transfer=excluded.is_transfer,enabled=excluded.enabled where transaction_rule."user"=${user} returning id`,
                "Rule is unavailable",
            );
            break;
        }
        case "rule.delete":
            await sql`delete from stash.transaction_rule where id=${command.id} and "user"=${user}`;
            break;
        case "recurring.accept":
        case "recurring.dismiss": {
            const matched =
                suggestion &&
                (suggestion.key === command.key ||
                    suggestion.legacyKey === command.key)
                    ? suggestion
                    : undefined;
            const keys = matched?.legacyKey
                ? [matched.key, matched.legacyKey]
                : [command.key];

            // Check both identities under the owner's lock before creating a budget or decision
            if (
                (
                    await sql`select group_key from stash.recurring_decision where "user"=${user} and group_key=any(${keys}::text[])`
                ).length
            )
                break;

            if (!matched)
                throw new DomainError(
                    "This suggestion has changed. Refresh to review the latest payments",
                );

            let budget: string | null = null;
            if (command.action === "recurring.accept")
                budget = await createRecurringBudget(sql, user, matched);
            await sql`insert into stash.recurring_decision("user",group_key,decision,budget_id) values(${user},${matched.key},${command.action === "recurring.accept" ? "accepted" : "dismissed"},${budget})`;
            break;
        }
    }

    return { success: true };
};

/** Validates the command and applies it in one database transaction. */
export const writeTransaction = (
    user: string,
    input: TransactionCommand,
    suggestion?: RecurringSuggestionWithEvidence,
): Promise<TransactionWriteResult> => {
    const command = transactionCommand.parse(input);

    return inTransaction((sql) =>
        writeTransactionInTransaction(sql, user, command, suggestion),
    );
};

/** Rejects category assignments that the owner's current catalogue cannot resolve. */
const requireCategory = async (
    sql: Transaction,
    user: string,
    name: string,
): Promise<void> => {
    requireRow(
        await sql`select 1 where stash.stash_transaction_category_available(${user},${name})`,
        "Choose an available category from the list",
    );
};
