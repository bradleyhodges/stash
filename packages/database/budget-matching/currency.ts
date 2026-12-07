const SUPPORTED_CURRENCIES = new Set(Intl.supportedValuesOf("currency"));

const currencyFactors = new Map<string, number>();

/** Cache Intl precision only for supported currencies; unknown money stays unavailable. */
export const currencyMinorUnitFactor = (
    currency: string | null,
): number | undefined => {
    const code = currency?.toUpperCase();
    if (!code || !SUPPORTED_CURRENCIES.has(code)) return undefined;

    const cached = currencyFactors.get(code);
    if (cached !== undefined) return cached;

    // Cache the formatter's precision for future charges in the same currency
    const digits =
        new Intl.NumberFormat("en", {
            style: "currency",
            currency: code,
        }).resolvedOptions().maximumFractionDigits ?? 2;
    const factor = 10 ** digits;
    currencyFactors.set(code, factor);

    return factor;
};
