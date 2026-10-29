import { parseMoney } from "@/lib/maskito";

export const fieldText = (form: FormData, key: string) =>
    String(form.get(key) ?? "").trim();
export const fieldNumber = (form: FormData, key: string) => {
    const value = fieldText(form, key);
    const number = parseMoney(value);
    if (!value || !Number.isFinite(number))
        throw new Error(
            `Enter a valid ${key.replaceAll(/([A-Z])/g, " $1").toLowerCase()}.`,
        );

    return number;
};

/** Date-only inputs use the browser's local calendar rather than UTC slicing. */
export function today() {
    const date = new Date();

    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
