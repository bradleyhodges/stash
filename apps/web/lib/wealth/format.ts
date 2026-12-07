const MAX_CURRENCY_FORMATTERS = 64;
const CURRENCY_FORMATTERS = new Map<string, Intl.NumberFormat>();

/**
 * Formats a monetary value without turning an unknown balance into zero.
 *
 * @param amount - The amount in the currency's major unit.
 * @param currency - The currency code, or a flag for whole Australian dollars.
 * @param noDecimals - Whether to round to whole units when a currency is supplied.
 * @returns The formatted amount or the unavailable value label.
 */
export const money = (
    amount: number | null | undefined,
    currency: string | boolean | undefined = "AUD",
    noDecimals: boolean = false,
): string => {
    // Preserve the shorthand used by Australian dollar displays
    if (typeof currency === "boolean") {
        noDecimals = currency;
        currency = "AUD";
    }

    // Keep missing balances and unsupported feed codes out of the formatter
    if (amount === null || amount === undefined || !Number.isFinite(amount))
        return "Not available";
    if (!/^[A-Z]{3}$/i.test(currency)) return "Not available";

    // Format equivalent currency codes with one instance per precision mode
    const normalizedCurrency = currency.toUpperCase();
    const key = noDecimals ? `${normalizedCurrency}:whole` : normalizedCurrency;
    const cached = CURRENCY_FORMATTERS.get(key);
    if (cached) return cached.format(amount);

    // Keep the currency's native minor-unit precision unless the display requests whole units
    const formatter = new Intl.NumberFormat("en-AU", {
        style: "currency",
        currency: normalizedCurrency,
        maximumFractionDigits: noDecimals ? 0 : undefined,
    });

    // Limit entries for unusual currency codes on long-lived clients and servers
    if (CURRENCY_FORMATTERS.size >= MAX_CURRENCY_FORMATTERS) {
        const oldest = CURRENCY_FORMATTERS.keys().next();
        if (!oldest.done) CURRENCY_FORMATTERS.delete(oldest.value);
    }

    CURRENCY_FORMATTERS.set(key, formatter);

    return formatter.format(amount);
};

export function dateLabel(value: string | null | undefined) {
    if (!value) return "Not recorded";
    const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);

    return Number.isNaN(date.valueOf())
        ? "Not recorded"
        : wealthDateFormatter.format(date);
}

export function percent(value: number, precision = 1) {
    return `${new Intl.NumberFormat("en-AU", { maximumFractionDigits: precision }).format(value)}%`;
}

const wealthDateFormatter = new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
});
