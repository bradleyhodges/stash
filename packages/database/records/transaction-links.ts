/** Provider transaction IDs are scoped by connection and account. */
export function transactionHref({
    id,
    connectionId,
    accountId,
}: {
    id: string;
    connectionId: string;
    accountId: string;
}): string {
    const query = new URLSearchParams({
        connection: connectionId,
        account: accountId,
    });
    return `/transactions/${encodeURIComponent(id)}?${query}`;
}
