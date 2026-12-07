import type { BankAccount } from "./types";

const RECENT_BALANCE_WINDOW_MS = 2 * 86_400_000;
const OTHER_ACCOUNTS_LABEL = "Other accounts";

type AccountHealth = "unavailable" | "older" | "recent";

/** Provider type identifiers remain unchanged in data and get readable labels in the UI. */
export const accountTypeLabel = (type: string): string =>
    type
        .replaceAll(/[-_]/g, " ")
        .replace(/^\w/, (letter) => letter.toUpperCase());

/**
 * Classifies balance freshness from the available observation and the feed status.
 *
 * @param account - The saved bank-feed account.
 * @param now - The time used to measure age, in Unix milliseconds.
 *
 * @returns The display status for the account balance.
 */
export const accountHealth = (
    account: BankAccount,
    now: number = Date.now(),
): AccountHealth => {
    if (account.balance === null || account.freshness === "unavailable")
        return "unavailable";

    const observed = account.observedAt
        ? Date.parse(account.observedAt)
        : Number.NaN;

    // Treat missing timestamps and a stale provider flag as old observations
    if (
        account.freshness === "stale" ||
        !Number.isFinite(observed) ||
        observed < now - RECENT_BALANCE_WINDOW_MS
    )
        return "older";

    return "recent";
};

/** Filter the loaded page only; pagination remains visible and scoped explicitly. */
export const filterAccounts = (
    accounts: BankAccount[],
    search: string,
    health: "all" | "attention",
    type: string,
    now: number = Date.now(),
): BankAccount[] => {
    const needle = search.trim().toLocaleLowerCase();

    return accounts.filter(
        (account) =>
            (!needle ||
                [
                    account.name,
                    account.bankName,
                    account.institution,
                    accountTypeLabel(account.type),
                    account.currency,
                ].some((value) =>
                    value?.toLocaleLowerCase().includes(needle),
                )) &&
            (health === "all" || accountHealth(account, now) !== "recent") &&
            (!type || account.type === type),
    );
};

/** Groups loaded accounts by institution and sorts the display groups by name. */
export const groupAccounts = (
    accounts: BankAccount[],
): [string, BankAccount[]][] => {
    const groups = new Map<string, BankAccount[]>();

    for (const account of accounts) {
        const name = account.institution || OTHER_ACCOUNTS_LABEL;
        const rows = groups.get(name) ?? [];
        rows.push(account);
        groups.set(name, rows);
    }

    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
};
