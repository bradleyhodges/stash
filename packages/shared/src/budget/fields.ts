import { z } from "zod/v4";

/** Budget amounts are finite, nonnegative values with at most two decimal places. */
export const budgetMoneySchema = z
    .number()
    .finite()
    .min(0)
    .max(1_000_000_000)
    .refine(
        (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001,
        "Use at most two decimal places",
    );
