import "server-only";

import {
    type PayeeCommand,
    payeeCommandSchema,
} from "@repo/shared/payees/schemas";
import { DomainError } from "../query";
import { inTransaction, lockOwner, type Transaction } from "../transaction";

type PayeeWriteResult = { id: string };

/**
 * Applies a payee command under the lock shared with budget mutations.
 *
 * @param sql - The active transaction.
 * @param user - The owner of the payees and budget references.
 * @param input - The action and the expected link count for a merge.
 *
 * @returns The persisted payee ID, or the retained target ID after a merge.
 */
export const writePayeeInTransaction = async (
    sql: Transaction,
    user: string,
    input: PayeeCommand,
): Promise<PayeeWriteResult> => {
    const parsed = payeeCommandSchema.safeParse(input);
    if (!parsed.success)
        throw new DomainError("Check the payee name and try again", 400);

    const command = parsed.data;
    await lockOwner(sql, user);

    if (command.action === "create") {
        // Reuse the owner's active normalised name and require explicit restoration of archived entries
        const [existing] = await sql<
            { id: string; archived_at: string | null }[]
        >`
            select id,archived_at from stash.payee where "user"=${user}
                and normalized_name=lower(btrim(regexp_replace(${command.name}, '[[:space:]]+', ' ', 'g')))`;
        if (existing?.archived_at)
            throw new DomainError(
                "This payee is archived. Restore it before using it again.",
            );
        if (existing) return { id: existing.id };

        const [created] = await sql<
            { id: string }[]
        >`insert into stash.payee("user",name) values(${user},${command.name}) returning id`;

        return { id: created.id };
    }

    const [payee] = await sql<
        { id: string }[]
    >`select id from stash.payee where "user"=${user} and id=${command.id}`;
    if (!payee) {
        if (command.action === "delete") return { id: command.id };
        throw new DomainError("This payee is no longer available", 404);
    }

    if (command.action === "merge") {
        if (command.id === command.targetId)
            throw new DomainError("Choose a different payee to keep", 400);
        const [target] = await sql<{ id: string; name: string }[]>`
            select id,name from stash.payee
            where "user"=${user} and id=${command.targetId} and archived_at is null`;
        if (!target)
            throw new DomainError("Choose an active payee from your list", 404);

        // Require the same link count the owner reviewed before moving budget references
        const [links] = await sql<{ count: number }[]>`
            select count(*)::int as count from stash.budget_assignment
            where "user"=${user} and payee_id=${command.id}`;
        if (links.count !== command.expectedItemCount)
            throw new DomainError(
                "The linked budget items have changed. Refresh Payees and review the merge again.",
                409,
            );

        await sql`update stash.budget_assignment
            set payee_id=${target.id},merchant=${target.name},updated_at=now()
            where "user"=${user} and payee_id=${command.id}`;
        await sql`update stash.payee set archived_at=coalesce(archived_at,now()),updated_at=now()
            where "user"=${user} and id=${command.id}`;

        return { id: target.id };
    }

    if (command.action === "rename") {
        const duplicates =
            await sql`select id from stash.payee where "user"=${user}
                and normalized_name=lower(btrim(regexp_replace(${command.name}, '[[:space:]]+', ' ', 'g')))
                and id<>${command.id}`;
        if (duplicates.length)
            throw new DomainError(
                "You already have a payee with this name. Choose a different name.",
            );
        await sql`update stash.payee set name=${command.name},updated_at=now() where "user"=${user} and id=${command.id}`;
    } else if (command.action === "delete") {
        // Keep budget references intact by requiring archive for linked payees
        const linked =
            await sql`select 1 from stash.budget_assignment where "user"=${user} and payee_id=${command.id} limit 1`;
        if (linked.length)
            throw new DomainError(
                "This payee is used by budget items. Archive it to keep those links.",
            );
        await sql`delete from stash.payee where "user"=${user} and id=${command.id}`;
    } else {
        await sql`update stash.payee set archived_at=${command.action === "archive" ? sql`coalesce(archived_at,now())` : null},updated_at=now() where "user"=${user} and id=${command.id}`;
    }

    return { id: command.id };
};

/** Applies one payee command atomically with its budget reference changes. */
export const writePayee = (
    user: string,
    command: PayeeCommand,
): Promise<PayeeWriteResult> =>
    inTransaction((sql) => writePayeeInTransaction(sql, user, command));
