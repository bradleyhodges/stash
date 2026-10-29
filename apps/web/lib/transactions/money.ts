const currencies = new Set(Intl.supportedValuesOf("currency"));
/** Redbark Money.amount is an integer in ISO currency minor units.
 * Unknown currencies and unsafe integers remain unavailable, never guessed.
 */
export function fromMinorUnits(
    amount: number | null,
    currency: string | null,
): number | null {
    if (
        amount === null ||
        !Number.isSafeInteger(amount) ||
        !currency ||
        !currencies.has(currency.toUpperCase())
    )
        return null;
    const digits = new Intl.NumberFormat("en", {
        style: "currency",
        currency: currency.toUpperCase(),
    }).resolvedOptions().maximumFractionDigits;

    return amount / 10 ** (digits ?? 2);
}
