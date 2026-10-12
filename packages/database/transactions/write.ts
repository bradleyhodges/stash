import "server-only";
import { DomainError } from "../query";
import {
    inTransaction,
    lockOwner,
    requireRow,
    type Transaction,
} from "../transaction";
import { transactionCommand } from "./schemas";
import type { RecurringSuggestion, TransactionCommand } from "./types";

/** Reject invented or retired categories at the write boundary, including direct API calls. */
async function requireCategory(sql: Transaction, user: string, name: string) {
    requireRow(
        await sql`select 1 where public.stash_transaction_category_available(${user},${name})`,
        "Choose an available category from the list",
    );
}

/** Callers must derive recurring suggestions from cached owned receipts, never from request payloads. */
export async function writeTransactionInTransaction(
    sql: Transaction,
    user: string,
    input: TransactionCommand,
    suggestion?: RecurringSuggestion,
) {
    const command = transactionCommand.parse(input);
    await lockOwner(sql, user);
    switch (command.action) {
        case "annotate": {
            requireRow(
                await sql`select t.id from public.redbark_transaction t join public.user_redbark u on u.id=t.user_redbark_id join public.redbark_account a on a.id=t.account_id and a.user_redbark_id=t.user_redbark_id where u."user"=${user} and a."user"=${user} and a.deleted_at is null and t.user_redbark_id=${command.connectionId} and t.account_id=${command.accountId} and t.id=${command.transactionId} and t.deleted_at is null`,
                "Transaction is unavailable",
            );
            const [existing] = await sql<
                { category: string }[]
            >`select category from public.transaction_annotation where "user"=${user} and user_redbark_id=${command.connectionId} and account_id=${command.accountId} and transaction_id=${command.transactionId}`;
            if (existing?.category !== command.category)
                await requireCategory(sql, user, command.category);
            await sql`insert into public.transaction_annotation ${sql({ user, user_redbark_id: command.connectionId, account_id: command.accountId, transaction_id: command.transactionId, category: command.category, note: command.note, is_transfer: command.isTransfer })} on conflict("user",user_redbark_id,account_id,transaction_id) do update set category=excluded.category,note=excluded.note,is_transfer=excluded.is_transfer,updated_at=now()`;
            break;
        }
        case "rule.save": {
            const r = command.rule;
            const [existing] = await sql<
                { user: string; category: string }[]
            >`select "user",category from public.transaction_rule where id=${r.id}`;
            if (existing && existing.user !== user)
                throw new DomainError("Rule is unavailable");
            if (!existing) {
                const [{ count }] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from public.transaction_rule where "user"=${user}`;
                if (count >= 100)
                    throw new DomainError(
                        "Remove a transaction rule before adding another",
                    );
            }
            if (existing?.category !== r.category)
                await requireCategory(sql, user, r.category);
            // The conflict predicate also fences a concurrent insert by a different owner.
            requireRow(
                await sql`insert into public.transaction_rule ${sql({ id: r.id, user, name: r.name, pattern: r.pattern, conditions: sql.json(r.conditions), category: r.category, direction: r.direction, is_transfer: r.isTransfer, enabled: r.enabled })} on conflict(id) do update set name=excluded.name,pattern=excluded.pattern,conditions=excluded.conditions,category=excluded.category,direction=excluded.direction,is_transfer=excluded.is_transfer,enabled=excluded.enabled where transaction_rule."user"=${user} returning id`,
                "Rule is unavailable",
            );
            break;
        }
        case "rule.delete":
            await sql`delete from public.transaction_rule where id=${command.id} and "user"=${user}`;
            break;
        case "recurring.accept":
        case "recurring.dismiss": {
            if (
                (
                    await sql`select group_key from public.recurring_decision where "user"=${user} and group_key=${command.key}`
                ).length
            )
                break;
            if (!suggestion || suggestion.key !== command.key)
                throw new DomainError(
                    "This suggestion has changed. Refresh to review the latest payments",
                );
            let budget: string | null = null;
            if (command.action === "recurring.accept")
                budget = requireRow(
                    await sql<
                        { id: string }[]
                    >`insert into public.budget ${sql({ user, name: suggestion.name.slice(0, 120), direction: suggestion.direction, amount: suggestion.amount, currency: suggestion.currency, frequency: suggestion.frequency, next_due: suggestion.nextDue })} returning id`,
                ).id;
            await sql`insert into public.recurring_decision("user",group_key,decision,budget_id) values(${user},${command.key},${command.action === "recurring.accept" ? "accepted" : "dismissed"},${budget})`;
            break;
        }
    }
    return { success: true as const };
}
export function writeTransaction(
    user: string,
    input: TransactionCommand,
    suggestion?: RecurringSuggestion,
) {
    const command = transactionCommand.parse(input);
    return inTransaction((sql) =>
        writeTransactionInTransaction(sql, user, command, suggestion),
    );
}
