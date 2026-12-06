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
import { createRecurringBudget } from "./recurring";
import { transactionCommand } from "./schemas";
import type {
    RecurringSuggestionWithEvidence,
    TransactionCommand,
} from "./types";

/** Reject invented or retired categories at the write boundary, including direct API calls. */
async function requireCategory(sql: Transaction, user: string, name: string) {
    requireRow(
        await sql`select 1 where stash.stash_transaction_category_available(${user},${name})`,
        "Choose an available category from the list",
    );
}

/** Callers must derive recurring suggestions from cached owned receipts, never from request payloads. */
export async function writeTransactionInTransaction(
    sql: Transaction,
    user: string,
    input: TransactionCommand,
    suggestion?: RecurringSuggestionWithEvidence,
) {
    const command = transactionCommand.parse(input);
    await lockOwner(sql, user);
    switch (command.action) {
        case "annotate": {
            requireRow(
                await sql`select t.id from stash.redbark_transaction t join stash.user_redbark u on u.id=t.user_redbark_id join stash.redbark_account a on a.id=t.account_id and a.user_redbark_id=t.user_redbark_id where u."user"=${user} and a."user"=${user} and a.deleted_at is null and t.user_redbark_id=${command.connectionId} and t.account_id=${command.accountId} and t.id=${command.transactionId} and t.deleted_at is null`,
                "Transaction is unavailable",
            );
            const [existing] = await sql<
                { category: string }[]
            >`select category from stash.transaction_annotation where "user"=${user} and user_redbark_id=${command.connectionId} and account_id=${command.accountId} and transaction_id=${command.transactionId}`;
            if (existing?.category !== command.category)
                await requireCategory(sql, user, command.category);
            if (command.budgetItemId) {
                const [charge] = await readBillCharges(sql, user, {
                    identities: [
                        {
                            connectionId: command.connectionId,
                            accountId: command.accountId,
                            transactionId: command.transactionId,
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
            await sql`insert into stash.transaction_annotation ${sql({ user, user_redbark_id: command.connectionId, account_id: command.accountId, transaction_id: command.transactionId, category: command.category, note: command.note, is_transfer: command.isTransfer })} on conflict("user",user_redbark_id,account_id,transaction_id) do update set category=excluded.category,note=excluded.note,is_transfer=excluded.is_transfer,updated_at=now()`;
            if (command.budgetItemId !== undefined || command.isTransfer)
                await sql`update stash.transaction_annotation set budget_id=${command.isTransfer ? null : (command.budgetItemId ?? null)} where "user"=${user} and user_redbark_id=${command.connectionId} and account_id=${command.accountId} and transaction_id=${command.transactionId}`;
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
                if (count >= 100)
                    throw new DomainError(
                        "Remove a transaction rule before adding another",
                    );
            }
            // Disabled rules can retain a category that was retired after the rule was created.
            if (r.enabled || existing?.category !== r.category)
                await requireCategory(sql, user, r.category);
            // The conflict predicate also fences a concurrent insert by a different owner.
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

            // Check both identities under the owner's lock before creating a budget or decision.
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

    return { success: true as const };
}
export function writeTransaction(
    user: string,
    input: TransactionCommand,
    suggestion?: RecurringSuggestionWithEvidence,
) {
    const command = transactionCommand.parse(input);

    return inTransaction((sql) =>
        writeTransactionInTransaction(sql, user, command, suggestion),
    );
}
