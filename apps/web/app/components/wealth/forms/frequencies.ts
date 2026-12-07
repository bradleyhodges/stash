import type { Frequency } from "@/lib/wealth/types";

export const FREQUENCIES: { value: Frequency; label: string }[] = [
    { value: "week", label: "Weekly" },
    { value: "fortnight", label: "Fortnightly" },
    { value: "month", label: "Monthly" },
    { value: "two-months", label: "Every two months" },
    { value: "quarter", label: "Quarterly" },
    { value: "year", label: "Yearly" },
];
