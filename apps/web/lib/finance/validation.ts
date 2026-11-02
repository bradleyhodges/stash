/** Bounds keep scenario arithmetic finite without accepting missing or non-numeric input. */
export function boundedNumber(
    value: number,
    label: string,
    min = 0,
    max = 1e12,
): number {
    if (!Number.isFinite(value) || value < min || value > max) {
        throw new RangeError(`${label} must be between ${min} and ${max}.`);
    }

    return value;
}

export function boundedInteger(
    value: number,
    label: string,
    min: number,
    max: number,
): number {
    boundedNumber(value, label, min, max);
    if (!Number.isInteger(value))
        throw new RangeError(`${label} must be a whole number.`);

    return value;
}

/** Round at reporting boundaries only; intermediate lot/projection values retain precision. */
export const roundMoney = (value: number): number =>
    Math.round((value + Number.EPSILON) * 100) / 100;
