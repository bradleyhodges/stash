import { z } from "zod/v4";

export const budgetMoneySchema = z
    .number()
    .finite()
    .min(0)
    .max(1_000_000_000)
    .refine(
        (v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.0001,
        "Use at most two decimal places",
    );
