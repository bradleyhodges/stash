const supportedCurrencies = new Set(Intl.supportedValuesOf("currency"));
const factors = new Map<string, number>();

/** Cache Intl precision only for supported currencies; unknown money stays unavailable. */
export function currencyMinorUnitFactor(
    currency: string | null,
): number | undefined {
    const code = currency?.toUpperCase();
    if (!code || !supportedCurrencies.has(code)) return undefined;
    const cached = factors.get(code);
    if (cached !== undefined) return cached;
    const digits =
        new Intl.NumberFormat("en", {
            style: "currency",
            currency: code,
        }).resolvedOptions().maximumFractionDigits ?? 2;
    const factor = 10 ** digits;
    factors.set(code, factor);

    return factor;
}
