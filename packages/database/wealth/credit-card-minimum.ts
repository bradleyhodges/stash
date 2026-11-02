import { decimalUnits, fromDecimalUnits } from "../decimal";

export const DEFAULT_CREDIT_MINIMUM_PERCENTAGE = 3;
export const DEFAULT_CREDIT_MINIMUM_FLOOR = 40;

/** Monthly card minimums cannot exceed the balance; round the percentage to currency cents. */
export function creditCardMinimum(
    balance: number,
    percentage: number,
    floor: number | null,
): number {
    const owing = decimalUnits(balance, 2);
    const percentageAmount =
        (owing * decimalUnits(percentage, 4) + 500000n) / 1000000n;
    const baseline = decimalUnits(floor ?? 0, 2);
    const minimum = percentageAmount > baseline ? percentageAmount : baseline;

    return fromDecimalUnits(minimum > owing ? owing : minimum, 2);
}
