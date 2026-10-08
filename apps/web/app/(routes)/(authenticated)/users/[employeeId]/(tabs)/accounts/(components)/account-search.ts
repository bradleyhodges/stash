export type SearchableAccount = {
    id: string;
    username: string | string[];
    displayName: string;
};

export const filterAccounts = <Account extends SearchableAccount>(
    accounts: Account[],
    query: string,
): Account[] => {
    const normalizedQuery = query.trim().toLowerCase();

    if (!normalizedQuery) {
        return accounts;
    }

    return accounts.filter((account) => {
        const usernames = Array.isArray(account.username)
            ? account.username
            : [account.username];
        const searchableValues = [
            account.id,
            ...usernames,
            account.displayName,
        ];

        return searchableValues.some((value) =>
            value.toLowerCase().includes(normalizedQuery),
        );
    });
};
