import { decimalUnits, fromDecimalUnits } from "@repo/database/decimal";
import { z } from "zod/v4";

const amount = z.number().finite();
const entry = z.object({ name: z.string(), amount });
const snapshot = z.object({
    date: z.iso.date(),
    value: amount,
    assets: amount.optional(),
    liabilities: amount.optional(),
    super: amount.optional(),
    incomplete: z.boolean(),
    excludedCurrencies: z.array(z.string()),
});
export const digestSchema = z.object({
    month: z.iso.date(),
    end: z.iso.date(),
    currency: z.literal("AUD"),
    spend: amount,
    previousSpend: amount,
    count: z.number().int(),
    accountCount: z.number().int(),
    excludedCurrencies: z.array(z.string()),
    unknownAmounts: z.number().int(),
    observedAt: z.string().nullable(),
    opening: snapshot.nullable(),
    closing: snapshot.nullable(),
    categories: z.array(entry).max(3),
    merchants: z.array(entry).max(3),
    purchases: z.array(entry.extend({ date: z.iso.date() })).max(3),
});
export type Digest = z.infer<typeof digestSchema>;
export type WealthMetric = "value" | "assets" | "liabilities" | "super";
/** A monthly delta needs two complete month-end snapshots; never invent a starting balance. */
export function wealthChange(
    digest: Digest,
    metric: WealthMetric = "value",
): number | null {
    const { opening, closing } = digest;
    const priorEnd = new Date(`${digest.month}T12:00:00Z`);
    priorEnd.setUTCDate(0);
    if (
        !opening ||
        !closing ||
        opening.date !== priorEnd.toISOString().slice(0, 10) ||
        closing.date !== digest.end ||
        opening.incomplete ||
        closing.incomplete ||
        opening.excludedCurrencies.length ||
        closing.excludedCurrencies.length
    )
        return null;
    const start = opening[metric];
    const end = closing[metric];

    return start !== undefined && end !== undefined
        ? fromDecimalUnits(decimalUnits(end, 16) - decimalUnits(start, 16), 16)
        : null;
}
const audFormatter = new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    maximumFractionDigits: 0,
});
export const aud = (value: number) => audFormatter.format(value);
export function calendarParts(now: Date, timeZone: string) {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        hourCycle: "h23",
    }).formatToParts(now);
    const get = (name: string) =>
        parts.find((p) => p.type === name)?.value ?? "";

    return {
        date: `${get("year")}-${get("month")}-${get("day")}`,
        day: Number(get("day")),
        hour: Number(get("hour")),
    };
}
export function priorMonth(date: string) {
    const value = new Date(`${date.slice(0, 7)}-01T12:00:00Z`);
    value.setUTCMonth(value.getUTCMonth() - 1);

    return value.toISOString().slice(0, 10);
}
