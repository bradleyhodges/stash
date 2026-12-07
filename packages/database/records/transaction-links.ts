import { toPublicId } from "@repo/shared/records/identifiers";

/** Local transaction IDs remain scoped by owned connection and account at the destination. */
export const transactionHref = ({
    id,
    connectionId,
    accountId,
}: {
    id: string;
    connectionId: string;
    accountId: string;
}): string => {
    const query = new URLSearchParams({
        connection: toPublicId("connection", connectionId),
        account: toPublicId("account", accountId),
    });

    return `/transactions/${toPublicId("txn", id)}?${query}`;
};
