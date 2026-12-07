import type { IncomeTarget } from "@/lib/income/types";

/**
 * Encodes a receipt target for a select control that accepts string values.
 *
 * @param target - The saved attribution target, if present.
 *
 * @returns The select value with any record ID appended after its target kind.
 */
export const targetValue = (target?: IncomeTarget | null): string =>
    target
        ? "id" in target
            ? `${target.type}:${target.id}`
            : target.type
        : "";

/**
 * Reads a disposition or record target from the receipt assignment control.
 *
 * @param value - The selected target value.
 *
 * @returns The corresponding attribution target.
 *
 * @throws {Error} If the value does not identify a supported type and required record ID.
 */
export const readTarget = (value: string): IncomeTarget => {
    if (value === "transfer" || value === "ignore") return { type: value };

    // Keep any remaining separators inside the record identifier
    const [type, ...parts] = value.split(":");
    if ((type !== "employment" && type !== "rental") || !parts.length)
        throw new Error("Choose an income source.");

    return { type, id: parts.join(":") };
};
