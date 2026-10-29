import type { ReactNode } from "react";

/**
 * Match type for field validation errors.
 * Can be a boolean or a key from the browser's ValidityState interface.
 * Source: BaseErrorProps["match"] (ComponentPropsWithoutRef<typeof FieldBase.Error>)
 */
export type FieldErrorMatch =
    | boolean
    | "badInput"
    | "customError"
    | "patternMismatch"
    | "rangeOverflow"
    | "rangeUnderflow"
    | "stepMismatch"
    | "tooLong"
    | "tooShort"
    | "typeMismatch"
    | "valid"
    | "valueMissing";

/**
 * Normalizes an error prop that may be a string or structured object
 * into the `{ message, match }` shape expected by `<Field>`.
 *
 * Returns `undefined` when the input is falsy.
 */
export function normalizeFieldError(
    error: string | { message: ReactNode; match: FieldErrorMatch } | undefined,
): { message: ReactNode; match: FieldErrorMatch } | undefined {
    if (!error) return undefined;
    if (typeof error === "string") return { message: error, match: true };

    return error;
}
