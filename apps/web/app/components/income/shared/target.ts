import type { IncomeTarget } from "@/lib/income/types";
export function targetValue(target?: IncomeTarget | null) {
    return target
        ? "id" in target
            ? `${target.type}:${target.id}`
            : target.type
        : "";
}
export function readTarget(value: string): IncomeTarget {
    if (value === "transfer" || value === "ignore") return { type: value };
    const [type, ...parts] = value.split(":");
    if ((type !== "employment" && type !== "rental") || !parts.length)
        throw new Error("Choose an income source.");

    return { type, id: parts.join(":") };
}
