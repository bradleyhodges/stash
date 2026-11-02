import type { BankAccount } from "./types";

/** Provider type identifiers remain unchanged in data and get readable labels in the UI. */
export function accountTypeLabel(type: string) {
    return type
        .replaceAll(/[-_]/g, " ")
        .replace(/^\w/, (letter) => letter.toUpperCase());
}

/** Freshness reflects saved observations, never an inferred live bank connection. */
export function accountHealth(
    account: BankAccount,
    now = Date.now(),
): "unavailable" | "older" | "recent" {
    if (account.balance === null || account.freshness === "unavailable")
        return "unavailable";
    const observed = account.observedAt
        ? Date.parse(account.observedAt)
        : Number.NaN;
    if (
        account.freshness === "stale" ||
        !Number.isFinite(observed) ||
        observed < now - 2 * 86_400_000
    )
        return "older";

    return "recent";
}

/** Filter the loaded page only; pagination remains visible and scoped explicitly. */
export function filterAccounts(
    accounts: BankAccount[],
    search: string,
    health: "all" | "attention",
    type: string,
    now = Date.now(),
) {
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
}

export function groupAccounts(accounts: BankAccount[]) {
    const groups = new Map<string, BankAccount[]>();
    for (const account of accounts) {
        const name = account.institution || "Other accounts";
        const rows = groups.get(name) ?? [];
        rows.push(account);
        groups.set(name, rows);
    }

    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}
