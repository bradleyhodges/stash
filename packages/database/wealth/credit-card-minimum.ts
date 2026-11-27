import { decimalUnits, fromDecimalUnits } from "../decimal";

export const DEFAULT_CREDIT_MINIMUM_PERCENTAGE = 3;
export const DEFAULT_CREDIT_MINIMUM_FLOOR = 40;

/** Round the percentage repayment to cents, apply the lender's floor, and cap it at the balance owed. */
export const creditCardMinimum = (
    balance: number,
    percentage: number,
    floor: number | null,
): number => {
    const owing = decimalUnits(balance, 2);
    const baseline = decimalUnits(floor ?? 0, 2);

    // Four decimal places of percentage precision give a denominator of one million.
    let payment = (owing * decimalUnits(percentage, 4) + 500_000n) / 1_000_000n;
    if (payment < baseline) payment = baseline;
    if (payment > owing) payment = owing;

    return fromDecimalUnits(payment, 2);
};
