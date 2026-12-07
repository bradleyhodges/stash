/** Keep user naming separate from provider updates. */
export const accountDisplayName = (account: {
    name: string | null;
    nickname?: string | null;
}): string => {
    return account.nickname?.trim() || account.name || "Bank account";
};
