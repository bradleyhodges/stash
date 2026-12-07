import type {
    Asset,
    BankAccount,
    Holding,
    Liability,
    SuperAccount,
    WealthSummary,
} from "@repo/shared/wealth/types";
import { decimalUnits, fromDecimalUnits } from "../decimal";

const WEALTH_DECIMAL_SCALE = 16;
const MILLISECONDS_PER_DAY = 86_400_000;
const BANK_FRESHNESS_DAYS = 2;
const HOLDING_FRESHNESS_DAYS = 7;
const ASSET_FRESHNESS_DAYS = 90;

/** Totals one currency using exact decimal arithmetic and counts linked accounts once. */
export const calculateWealthSummary = (
    portfolio: {
        assets: Asset[];
        accounts: BankAccount[];
        liabilities: Liability[];
        holdings: Holding[];
        superAccounts: SuperAccount[];
    },
    now: Date = new Date(),
    currency: string = "AUD",
): WealthSummary => {
    // Evaluate completeness using the same currency as the financial totals
    const data = {
        assets: portfolio.assets.filter((row) => row.currency === currency),
        accounts: portfolio.accounts.filter((row) => row.currency === currency),
        liabilities: portfolio.liabilities.filter(
            (row) => row.currency === currency,
        ),
        holdings: portfolio.holdings.filter((row) => row.currency === currency),
        superAccounts: portfolio.superAccounts.filter(
            (row) => row.currency === currency,
        ),
    };

    // A linked account contributes through its liability balance or credit
    const accounts = data.accounts.filter(
        (a) => !data.liabilities.some((l) => l.linkedAccountId === a.id),
    );
    const sum = <T extends { currency: string }>(
        rows: T[],
        value: (row: T) => bigint,
    ): bigint => rows.reduce((total, row) => total + value(row), 0n);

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

    /** Compares date-only records at the UTC calendar boundary. */
    const older = (date: string | null, days: number): boolean =>
        !date ||
        Date.parse(date) <
            (date.length === 10
                ? Date.parse(now.toISOString().slice(0, 10))
                : now.getTime()) -
                days * MILLISECONDS_PER_DAY;

    const staleBank = (
        freshness: string | null,
        date: string | null,
    ): boolean =>
        freshness === "stale" ||
        freshness === "unavailable" ||
        older(date, BANK_FRESHNESS_DAYS);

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
        data.assets.some((a) => older(a.valuationDate, ASSET_FRESHNESS_DAYS)) ||
        data.holdings.some(
            (h) => h.units > 0 && older(h.priceDate, HOLDING_FRESHNESS_DAYS),
        ) ||
        data.superAccounts.some((a) =>
            older(a.balanceDate, ASSET_FRESHNESS_DAYS),
        );

    const excludedCurrencies = [
        ...new Set(
            [
                ...portfolio.assets,
                ...portfolio.liabilities,
                ...portfolio.accounts,
                ...portfolio.holdings,
                ...portfolio.superAccounts,
            ]
                .map((a) => a.currency)
                .filter((c) => c !== currency),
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
};

const amount = (value: number): bigint =>
    decimalUnits(value, WEALTH_DECIMAL_SCALE);

const decimalNumber = (value: bigint): number =>
    fromDecimalUnits(value, WEALTH_DECIMAL_SCALE);
