import "server-only";
import { requireRow, type Transaction } from "../transaction";
import type { WealthCommand } from "./types";

/** A user label never changes provider fields or their synchronization timestamps. */
export async function saveAccountNickname(
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: "account.nickname" }>,
): Promise<string> {
    const account = requireRow(
        await sql<{ id: string }[]>`
            update public.redbark_account a set nickname=${command.nickname}
            from public.user_redbark u
            where a.id=${command.id} and a."user"=${user} and a.deleted_at is null
                and u.id=a.user_redbark_id and u."user"=${user}
            returning a.id`,
        "Bank account is unavailable",
    );
    return account.id;
}
