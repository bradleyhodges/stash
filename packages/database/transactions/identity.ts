import "server-only";

import type { TransactionIdentity } from "@repo/shared/budget-matching/types";
import type { Transaction } from "../transaction";

/**
 * Resolve references held before a bank merge while preserving unavailable inputs for validation.
 *
 * @param sql - The transaction used by the current read or mutation.
 * @param user - The owner allowed to resolve the supplied identities.
 * @param identities - The prior or current complete transaction identities.
 *
 * @returns The corresponding identities in input order.
 */
export const resolveBankTransactionIdentities = async (
    sql: Transaction,
    user: string,
    identities: TransactionIdentity[],
): Promise<TransactionIdentity[]> => {
    if (!identities.length) return [];

    const inputs = identities.map(
        ({ connectionId, accountId, transactionId }) => ({
            connectionId,
            accountId,
            transactionId,
        }),
    );
    return sql<TransactionIdentity[]>`
        select coalesce(resolved.connection_id, input.value->>'connectionId') as "connectionId",
            coalesce(resolved.account_id, input.value->>'accountId') as "accountId",
            coalesce(resolved.transaction_id, input.value->>'transactionId') as "transactionId"
        from jsonb_array_elements(${sql.json(inputs)}::jsonb) with ordinality input(value,position)
        left join lateral stash.resolve_bank_transaction(${user}, input.value->>'connectionId',
            input.value->>'accountId', input.value->>'transactionId') resolved on true
        order by input.position`;
};
