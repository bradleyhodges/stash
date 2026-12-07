import "server-only";

import type { WealthCommand } from "@repo/shared/wealth/types";
import { requireRow, type Transaction } from "../transaction";

/** A user label never changes provider fields or their synchronization timestamps. */
export const saveAccountNickname = async (
    sql: Transaction,
    user: string,
    command: Extract<WealthCommand, { action: "account.nickname" }>,
): Promise<string> => {
    const account = requireRow(
        await sql<{ id: string }[]>`
            update stash.redbark_account a set nickname=${command.nickname}
            from stash.user_redbark u
            where a.id=${command.id} and a."user"=${user} and a.deleted_at is null
                and u.id=a.user_redbark_id and u."user"=${user}
            returning a.id`,
        "Bank account is unavailable",
    );

    return account.id;
};
