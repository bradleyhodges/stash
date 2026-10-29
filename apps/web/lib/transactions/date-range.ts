import { filterDay, filterInstant } from "@repo/database/transactions/filters";

export const datePresets = [
    { id: "24h", label: "Last 24 hours" },
    { id: "7d", label: "Last 7 days" },
    { id: "14d", label: "Last 14 days" },
    { id: "30d", label: "Last 30 days" },
    { id: "3m", label: "Last 3 months" },
    { id: "12m", label: "Last 12 months" },
] as const;
export type DatePreset = (typeof datePresets)[number]["id"];
export interface DateSelection {
    from: string;
    to: string;
    preset?: DatePreset;
}

/** Month presets clamp at month-end; all presets are resolved once when applied. */
export function presetRange(
    preset: DatePreset,
    now = new Date(),
): DateSelection {
    const end = new Date(Math.floor(now.getTime() / 60000) * 60000);
    const start = new Date(end);
    if (preset.endsWith("m")) {
        const perth = new Date(end.getTime() + 8 * 3600000);
        const day = perth.getUTCDate();
        perth.setUTCDate(1);
        perth.setUTCMonth(perth.getUTCMonth() - Number.parseInt(preset, 10));
        const lastDay = new Date(
            Date.UTC(perth.getUTCFullYear(), perth.getUTCMonth() + 1, 0),
        ).getUTCDate();
        perth.setUTCDate(Math.min(day, lastDay));
        start.setTime(perth.getTime() - 8 * 3600000);
    } else
        start.setTime(
            end.getTime() -
                (preset === "24h" ? 1 : Number.parseInt(preset, 10)) * 86400000,
        );

    return { from: start.toISOString(), to: end.toISOString(), preset };
}

export function rangeInput(value: string, end = false) {
    if (!value) return "";

    return new Date(filterInstant(value, end) + 8 * 3600000)
        .toISOString()
        .slice(0, 16);
}

export function inputInstant(value: string) {
    return value ? `${value}:00+08:00` : "";
}

export function rangeLabel(range: DateSelection) {
    if (range.preset)
        return (
            datePresets.find((p) => p.id === range.preset)?.label ??
            "Custom range"
        );
    if (!range.from && !range.to) return "All time";
    const label = (date: string) =>
        new Date(`${filterDay(date)}T12:00:00`).toLocaleDateString("en-AU", {
            day: "numeric",
            month: "short",
            year: "numeric",
        });
    if (!range.from) return `Until ${label(range.to)}`;
    if (!range.to) return `From ${label(range.from)}`;

    return `${label(range.from)} – ${label(range.to)}`;
}
