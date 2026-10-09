/** Compare financial decimals without coercing PostgreSQL numeric values to floating point. */
export function decimalUnits(value: string | number, scale = 8): bigint {
    const [coefficient, exponentText = "0"] = String(value)
        .toLowerCase()
        .split("e");
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(coefficient ?? "");
    const exponent = Number(exponentText);
    if (!match || !Number.isInteger(exponent) || Math.abs(exponent) > 100)
        throw new Error("Invalid decimal");
    const fraction = match[3] ?? "";
    const digits = BigInt(`${match[1]}${match[2]}${fraction}`);
    const shift = scale + exponent - fraction.length;
    if (shift >= 0) return digits * 10n ** BigInt(shift);
    const divisor = 10n ** BigInt(-shift);
    if (digits % divisor !== 0n) throw new Error("Decimal precision exceeded");
    return digits / divisor;
}
