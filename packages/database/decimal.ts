const DEFAULT_DECIMAL_SCALE = 8;

const MAX_DECIMAL_EXPONENT = 100;

/**
 * Converts a financial decimal to fixed-scale integer units without rounding.
 *
 * @param value - A PostgreSQL decimal string or a numeric value.
 * @param scale - The number of fractional digits represented by the result.
 *
 * @returns Exact integer units at the requested scale.
 *
 * @throws {Error} If the format is invalid or would lose precision.
 */
export const decimalUnits = (
    value: string | number,
    scale: number = DEFAULT_DECIMAL_SCALE,
): bigint => {
    // Parse the decimal coefficient and exponent before applying the requested scale
    const [coefficient, exponentText = "0"] = String(value)
        .toLowerCase()
        .split("e");
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(coefficient ?? "");
    const exponent = Number(exponentText);
    if (
        !match ||
        !Number.isInteger(exponent) ||
        Math.abs(exponent) > MAX_DECIMAL_EXPONENT
    )
        throw new Error("Invalid decimal");

    const fraction = match[3] ?? "";
    const digits = BigInt(`${match[1]}${match[2]}${fraction}`);
    const shift = scale + exponent - fraction.length;
    if (shift >= 0) return digits * 10n ** BigInt(shift);

    // Reject any fractional units beyond the requested scale
    const divisor = 10n ** BigInt(-shift);
    if (digits % divisor !== 0n) throw new Error("Decimal precision exceeded");

    return digits / divisor;
};

/** Convert once through decimal text so an intermediate float cannot shift rounding boundaries. */
export const fromDecimalUnits = (
    value: bigint,
    scale: number = DEFAULT_DECIMAL_SCALE,
): number => {
    if (scale === 0) return Number(value);

    const sign = value < 0n ? "-" : "";
    const digits = (value < 0n ? -value : value)
        .toString()
        .padStart(scale + 1, "0");

    return Number(`${sign}${digits.slice(0, -scale)}.${digits.slice(-scale)}`);
};
