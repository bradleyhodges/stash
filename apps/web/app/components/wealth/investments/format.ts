import type { InvestmentKind } from "@/lib/wealth/types";

export const INVESTMENT_LABELS: Record<InvestmentKind, string> = {
    etf: "ETF",
    share: "Share",
    "managed-fund": "Managed fund",
    crypto: "Cryptocurrency",
    other: "Other",
};

const priceFormatters = new Map<string, Intl.NumberFormat>();

/** Preserve sub-cent prices for fractional holdings while reusing each currency formatter. */
export const unitPrice = (amount: number, currency: string): string => {
    if (!Number.isFinite(amount) || !/^[A-Z]{3}$/.test(currency))
        return "Not available";
    let formatter = priceFormatters.get(currency);
    if (!formatter) {
        formatter = new Intl.NumberFormat("en-AU", {
            style: "currency",
            currency,
            maximumFractionDigits: 8,
        });
        priceFormatters.set(currency, formatter);
    }

    return formatter.format(amount);
};
