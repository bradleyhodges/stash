import { z } from "zod/v4";

const exceptionDatesSchema = z
    .array(z.iso.date())
    .max(100)
    .refine(
        (values) => new Set(values).size === values.length,
        "Use each date once",
    )
    .optional();

/** Persists explicit schedule exceptions as unique civil dates. */
export const recurrenceExceptionsSchema = {
    additionalDates: exceptionDatesSchema,
    excludedDates: exceptionDatesSchema,
};
