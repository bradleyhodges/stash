/** Locale-aware display without turning an unknown balance into zero. */
export function money(
    amount: number | null | undefined,
    currency: string | boolean | undefined = "AUD",
    noDecimals = false,
) {
    // For simplicity, currency can be passed as a boolean, which will be treated as the noDecimals
    // flag, or a string, which will be treated as the currency code.
    if (typeof currency === "boolean" && currency !== undefined) {
        noDecimals = currency;
        currency = "AUD";
    }

    if (amount === null || amount === undefined || !Number.isFinite(amount))
        return "Not available";
    if (!/^[A-Z]{3}$/i.test(currency)) return "Not available";

    return new Intl.NumberFormat("en-AU", {
        style: "currency",
        currency,
        maximumFractionDigits: noDecimals ? 0 : undefined,
    }).format(amount);
}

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
