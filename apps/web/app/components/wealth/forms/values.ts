import { parseMoney } from "@/lib/maskito";

export const fieldText = (form: FormData, key: string): string =>
    String(form.get(key) ?? "").trim();

/**
 * Parses a required amount using the same number format as the money fields.
 *
 * @param form - The submitted form data.
 * @param key - The field containing the amount.
 *
 * @returns The parsed finite number.
 *
 * @throws If the value was omitted or cannot be read as a finite amount.
 */
export const fieldNumber = (form: FormData, key: string): number => {
    const value = fieldText(form, key);
    const number = parseMoney(value);
    if (!value || !Number.isFinite(number))
        throw new Error(
            `Enter a valid ${key.replaceAll(/([A-Z])/g, " $1").toLowerCase()}.`,
        );

    return number;
};

/** Date-only inputs use the browser's local calendar rather than UTC slicing. */
export const today = (): string => {
    const date = new Date();

    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
