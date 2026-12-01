import { DEFAULT_LOCALE } from "./zone";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Largest unit first, so a date years old is described in years rather than in
 * thousands of days. Month and year lengths are averages, which is what makes
 * these labels approximate — and approximate is the point.
 */
const UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, number])[] = [
    ["year", 365.25 * DAY],
    ["month", 30.44 * DAY],
    ["week", 7 * DAY],
    ["day", DAY],
    ["hour", HOUR],
    ["minute", MINUTE],
];

/**
 * A unit is picked slightly before the gap fully reaches it, because the count is
 * rounded afterwards. Without the margin a gap of exactly 365 days falls short of
 * an average year and gets announced as "12 months".
 */
const SELECTION_MARGIN = 0.9;

const formatters = new Map<string, Intl.RelativeTimeFormat>();

const formatterFor = (locale: string) => {
    const existing = formatters.get(locale);

    if (existing) {
        return existing;
    }

    // `auto` is what turns -1 day into "yesterday" rather than "1 day ago".
    const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

    formatters.set(locale, formatter);

    return formatter;
};

export interface Elapsed {
    text: string;
    /** Milliseconds until the rounded count or its unit would change. */
    ttl: number;
}

/**
 * Describes the distance between an instant and now in the coarsest unit that
 * still says something, in either direction.
 */
export const describeElapsed = (
    epochMs: number,
    now: number,
    locale: string = DEFAULT_LOCALE,
): Elapsed => {
    const delta = epochMs - now;
    const magnitude = Math.abs(delta);
    const index = UNITS.findIndex(
        ([, size]) => magnitude >= size * SELECTION_MARGIN,
    );
    const [unit, size] = UNITS[index] ?? ["second", SECOND];
    const count = Math.round(delta / size);

    // The signed delta decreases on both sides of the instant. Rounding changes
    // just after its lower half-unit boundary.
    const untilCountChanges = Math.floor(delta - (count - 0.5) * size) + 1;
    const largerUnit = index === -1 ? UNITS.at(-1) : UNITS[index - 1];
    const untilUnitChanges =
        delta > 0
            ? index === -1
                ? Infinity
                : Math.floor(magnitude - size * SELECTION_MARGIN) + 1
            : largerUnit
              ? Math.ceil(largerUnit[1] * SELECTION_MARGIN - magnitude)
              : Infinity;

    return {
        text: formatterFor(locale).format(count, unit),
        ttl: Math.max(1, Math.min(untilCountChanges, untilUnitChanges)),
    };
};
