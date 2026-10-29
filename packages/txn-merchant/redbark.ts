import type { TransactionInput } from "./matcher.ts";

const currencies = new Set(Intl.supportedValuesOf("currency"));
const exponents = new Map<string, number>();

/** Adapt persisted Redbark integer minor units without floating-point conversion. */
export function fromRedbark(row: {
    description?: string | null;
    amount?: string | number | null;
    currency?: string | null;
}): TransactionInput {
    const result: TransactionInput = { description: row.description };
    const currency = row.currency?.toUpperCase();
    if (
        !currency ||
        !currencies.has(currency) ||
        row.amount === null ||
        row.amount === undefined
    )
        return result;
    if (typeof row.amount === "number" && !Number.isSafeInteger(row.amount))
        return result;
    const text = String(row.amount);
    if (!/^-?(?:0|[1-9][0-9]{0,29})$/.test(text)) return result;
    let digits = exponents.get(currency);
    if (digits === undefined) {
        digits = new Intl.NumberFormat("en", {
            style: "currency",
            currency,
        }).resolvedOptions().maximumFractionDigits;
        if (digits === undefined) return result;
        exponents.set(currency, digits);
    }
    const signed = BigInt(text);
    const absolute = (signed < 0n ? -signed : signed)
        .toString()
        .padStart(digits + 1, "0");
    const value = digits
        ? `${absolute.slice(0, -digits)}.${absolute.slice(-digits)}`
        : absolute;

    return {
        ...result,
        amount: { value, currency },
        debit: signed === 0n ? undefined : signed < 0n,
    };
}
