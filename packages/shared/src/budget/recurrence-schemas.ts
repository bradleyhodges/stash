import { z } from "zod/v4";

const dates = z
    .array(z.iso.date())
    .max(100)
    .refine(
        (values) => new Set(values).size === values.length,
        "Use each date once",
    )
    .optional();
export const recurrenceExceptionsSchema = {
    additionalDates: dates,
    excludedDates: dates,
};
