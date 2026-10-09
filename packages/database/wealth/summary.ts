import { decimalUnits } from "../decimal";
import type {
    Asset,
    BankAccount,
    Holding,
    Liability,
    SuperAccount,
    WealthSummary,
} from "./types";

const scale = 16;
const amount = (value: number) => decimalUnits(value, scale);
function decimalNumber(value: bigint) {
    const sign = value < 0n ? "-" : "",
        digits = (value < 0n ? -value : value)
            .toString()
            .padStart(scale + 1, "0");
    return Number(`${sign}${digits.slice(0, -scale)}.${digits.slice(-scale)}`);
}
/** AUD portfolio totals use all records and exact decimal addition; linked banks are counted once. */
export function calculateWealthSummary(
    data: {
        assets: Asset[];
        accounts: BankAccount[];
        liabilities: Liability[];
        holdings: Holding[];
        superAccounts: SuperAccount[];
    },
    now = new Date(),
): WealthSummary {
    const accounts = data.accounts.filter(
        (a) => !data.liabilities.some((l) => l.linkedAccountId === a.id),
    );
    const sum = <T extends { currency: string }>(
        rows: T[],
        value: (row: T) => bigint,
    ) =>
        rows.reduce(
            (total, row) => total + (row.currency === "AUD" ? value(row) : 0n),
            0n,
        );
    const bankAssets = sum(accounts, (a) =>
        amount(Math.max(a.balance ?? 0, 0)),
    );
    const credits = sum(data.liabilities, (l) =>
        l.balanceSource === "bank"
            ? amount(
                  Math.max(
                      data.accounts.find(
                          (a) =>
                              a.id === l.linkedAccountId &&
                              a.currency === l.currency,
                      )?.balance ?? 0,
                      0,
                  ),
              )
            : 0n,
    );
    const investments = sum(
        data.holdings,
        (h) => decimalUnits(h.units) * decimalUnits(h.currentPrice),
    );
    const assets =
        sum(data.assets, (a) => amount(a.currentValue)) +
        bankAssets +
        credits +
        investments;
    const liabilities =
        sum(data.liabilities, (l) => amount(l.effectiveBalance ?? 0)) +
        sum(accounts, (a) => amount(Math.max(-(a.balance ?? 0), 0)));
    const superBalance = sum(data.superAccounts, (a) => amount(a.balance));
    const older = (date: string | null, days: number) =>
        !date ||
        Date.parse(date) <
            (date.length === 10
                ? Date.parse(now.toISOString().slice(0, 10))
                : now.getTime()) -
                days * 86400000;
    const staleBank = (freshness: string | null, date: string | null) =>
        freshness === "stale" || freshness === "unavailable" || older(date, 2);
    const missingBalances =
        accounts.filter((a) => a.balance === null).length +
        data.liabilities.filter((l) => l.effectiveBalance === null).length;
    const incomplete =
        !!missingBalances ||
        accounts.some((a) => staleBank(a.freshness, a.observedAt)) ||
        data.liabilities.some(
            (l) =>
                l.balanceSource === "bank" &&
                staleBank(l.bankFreshness, l.bankObservedAt),
        ) ||
        data.assets.some((a) => older(a.valuationDate, 90)) ||
        data.holdings.some((h) => h.units > 0 && older(h.priceDate, 7)) ||
        data.superAccounts.some((a) => older(a.balanceDate, 90));
    const excludedCurrencies = [
        ...new Set(
            [
                ...data.assets,
                ...data.liabilities,
                ...accounts,
                ...data.holdings,
                ...data.superAccounts,
            ]
                .map((a) => a.currency)
                .filter((c) => c !== "AUD"),
        ),
    ].sort();
    return {
        assets: decimalNumber(assets),
        liabilities: decimalNumber(liabilities),
        super: decimalNumber(superBalance),
        netWorth: decimalNumber(assets + superBalance - liabilities),
        investable: decimalNumber(
            sum(
                data.assets.filter(
                    (a) => a.kind !== "vehicle" && !a.isPrimaryResidence,
                ),
                (a) => amount(a.currentValue),
            ) +
                bankAssets +
                credits +
                investments,
        ),
        excludedCurrencies,
        incomplete,
        missingBalances,
    };
}
