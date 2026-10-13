import "server-only";
import { DomainError } from "../query";
import { inTransaction, lockOwner, type Transaction } from "../transaction";
import { type PayeeCommand, payeeCommandSchema } from "./schemas";

/** Owner locking serializes names and budget references with all other financial writes. */
export async function writePayeeInTransaction(
    sql: Transaction,
    user: string,
    input: PayeeCommand,
) {
    const parsed = payeeCommandSchema.safeParse(input);
    if (!parsed.success)
        throw new DomainError("Check the payee name and try again", 400);
    const command = parsed.data;
    await lockOwner(sql, user);
    if (command.action === "create") {
        const [existing] = await sql<
            { id: string; archived_at: string | null }[]
        >`
            select id,archived_at from public.payee where "user"=${user}
                and normalized_name=lower(btrim(regexp_replace(${command.name}, '[[:space:]]+', ' ', 'g')))`;
        if (existing?.archived_at)
            throw new DomainError(
                "This payee is archived. Restore it before using it again.",
            );
        if (existing) return { id: existing.id };
        const [created] = await sql<
            { id: string }[]
        >`insert into public.payee("user",name) values(${user},${command.name}) returning id`;
        return { id: created.id };
    }
    const [payee] = await sql<
        { id: string }[]
    >`select id from public.payee where "user"=${user} and id=${command.id}`;
    if (!payee) {
        if (command.action === "delete") return { id: command.id };
        throw new DomainError("This payee is no longer available", 404);
    }
    if (command.action === "rename") {
        const duplicates =
            await sql`select id from public.payee where "user"=${user}
                and normalized_name=lower(btrim(regexp_replace(${command.name}, '[[:space:]]+', ' ', 'g')))
                and id<>${command.id}`;
        if (duplicates.length)
            throw new DomainError(
                "You already have a payee with this name. Choose a different name.",
            );
        await sql`update public.payee set name=${command.name},updated_at=now() where "user"=${user} and id=${command.id}`;
    } else if (command.action === "delete") {
        const linked =
            await sql`select 1 from public.budget_assignment where "user"=${user} and payee_id=${command.id} limit 1`;
        if (linked.length)
            throw new DomainError(
                "This payee is used by budget items. Archive it to keep those links.",
            );
        await sql`delete from public.payee where "user"=${user} and id=${command.id}`;
    } else {
        await sql`update public.payee set archived_at=${command.action === "archive" ? sql`coalesce(archived_at,now())` : null},updated_at=now() where "user"=${user} and id=${command.id}`;
    }
    return { id: command.id };
}

export function writePayee(user: string, command: PayeeCommand) {
    return inTransaction((sql) => writePayeeInTransaction(sql, user, command));
}
