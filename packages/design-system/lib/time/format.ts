import type { TemporalKind } from "./parse";
import {
    type CivilDateTime,
    civilDayNumber,
    civilPartsIn,
    DEFAULT_LOCALE,
    offsetLabel,
    offsetMinutesAt,
    UTC_ZONE,
    weekdayOf,
    zoneAbbreviation,
} from "./zone";

/**
 * Named presets rather than caller-supplied token strings by default. Formatting
 * is the one decision worth taking away from call sites: it is what keeps a date
 * looking the same everywhere, and it makes the whole app locale-aware for free.
 */
export type TimestampPreset =
    | "date"
    | "dateShort"
    | "dateLong"
    | "dayMonth"
    | "dayMonthShort"
    | "weekday"
    | "time"
    | "timeSeconds"
    | "dateTime"
    | "dateTimeSeconds"
    | "full"
    | "calendar";

/** Somewhere to render an instant: a named zone, or a bare offset with no zone behind it. */
export type ZoneTarget = { zone: string } | { offsetMinutes: number };

/** Explicit presentation preferences; calendar values and timezone conversion stay unchanged. */
export interface TimestampDisplayFormats {
    dateFormat: "DD/MM/YYYY" | "MM/DD/YYYY";
    timeFormat: "HH:mm" | "h:mm a";
}

/**
 * A bare offset has no zone to hand to `Intl`, so the instant is shifted by the
 * offset and read back in UTC, which lands on the same wall clock.
 */
const shift = (target: ZoneTarget, epochMs: number) =>
    "zone" in target ? epochMs : epochMs + target.offsetMinutes * 60_000;

const zoneOf = (target: ZoneTarget) =>
    "zone" in target ? target.zone : UTC_ZONE;

/** Wall clock reading of an instant at a target. */
export const civilPartsAt = (
    target: ZoneTarget,
    epochMs: number,
): CivilDateTime => civilPartsIn(zoneOf(target), shift(target, epochMs));

const formatters = new Map<string, Intl.DateTimeFormat>();

const withOptions = (
    epochMs: number,
    target: ZoneTarget,
    options: Intl.DateTimeFormatOptions,
    locale: string,
    cacheKey: string,
) => {
    const zone = zoneOf(target);
    const key = `${locale}|${zone}|${cacheKey}`;
    let formatter = formatters.get(key);

    if (!formatter) {
        // Preset keys are a fixed set, but caller-supplied options are not, so the
        // shared cache is bounded.
        if (formatters.size >= 512) {
            formatters.clear();
        }

        formatter = new Intl.DateTimeFormat(locale, {
            timeZone: zone,
            ...options,
        });

        formatters.set(key, formatter);
    }

    return formatter.format(shift(target, epochMs));
};

/**
 * Month and weekday names, asked for on their own.
 *
 * Requesting a name in isolation is the only way to be sure of getting the width
 * asked for: combined with a day and year, ICU matches the request to whichever
 * pattern its locale data prefers, and `en-AU` prefers a full month name.
 */
const NAME_OPTIONS = {
    monthLong: { month: "long" },
    monthShort: { month: "short" },
    weekdayLong: { weekday: "long" },
    weekdayShort: { weekday: "short" },
    weekdayNarrow: { weekday: "narrow" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

type NameKey = keyof typeof NAME_OPTIONS;

const nameFor = (
    epochMs: number,
    target: ZoneTarget,
    key: NameKey,
    locale: string,
) => withOptions(epochMs, target, NAME_OPTIONS[key], locale, key);

const pad2 = (value: number) => value.toString().padStart(2, "0");

/**
 * Ordered longest-first within each letter family so `YYYY` is never read as two
 * `YY`s. Square brackets escape a literal, as they do in Day.js.
 */
const TOKEN_PATTERN =
    /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|dd|HH|H|hh|h|mm|m|SSS|ss|s|A|a|ZZ|Z|z/g;

const offsetAt = (target: ZoneTarget, epochMs: number) =>
    "zone" in target
        ? offsetMinutesAt(target.zone, epochMs)
        : target.offsetMinutes;

const signedOffset = (offsetMinutes: number, separator: string) => {
    const magnitude = Math.abs(offsetMinutes);

    return `${offsetMinutes < 0 ? "-" : "+"}${pad2(Math.floor(magnitude / 60))}${separator}${pad2(magnitude % 60)}`;
};

/**
 * Day.js-compatible token formatting, for the times a caller needs a shape the
 * presets do not cover.
 *
 * Field order is fixed by the pattern, but month and weekday names still come from
 * the locale, so a pattern remains translatable even though it is not adaptive.
 */
const formatWithTokens = (
    epochMs: number,
    target: ZoneTarget,
    pattern: string,
    locale: string,
) => {
    const civil = civilPartsAt(target, epochMs);
    const name = (key: NameKey) => nameFor(epochMs, target, key, locale);
    const hour12 = civil.hour % 12 || 12;

    return pattern.replace(TOKEN_PATTERN, (match, literal?: string) => {
        if (literal !== undefined) {
            return literal;
        }

        switch (match) {
            case "YYYY":
                return civil.year.toString().padStart(4, "0");
            case "YY":
                return pad2(civil.year % 100);
            case "MMMM":
                return name("monthLong");
            case "MMM":
                return name("monthShort");
            case "MM":
                return pad2(civil.month);
            case "M":
                return civil.month.toString();
            case "DD":
                return pad2(civil.day);
            case "D":
                return civil.day.toString();
            case "dddd":
                return name("weekdayLong");
            case "ddd":
                return name("weekdayShort");
            case "dd":
                return name("weekdayNarrow");
            case "HH":
                return pad2(civil.hour);
            case "H":
                return civil.hour.toString();
            case "hh":
                return pad2(hour12);
            case "h":
                return hour12.toString();
            case "mm":
                return pad2(civil.minute);
            case "m":
                return civil.minute.toString();
            case "SSS":
                return civil.millisecond.toString().padStart(3, "0");
            case "ss":
                return pad2(civil.second);
            case "s":
                return civil.second.toString();
            case "A":
                return civil.hour < 12 ? "AM" : "PM";
            case "a":
                return civil.hour < 12 ? "am" : "pm";
            case "ZZ":
                return signedOffset(offsetAt(target, epochMs), "");
            case "Z":
                return signedOffset(offsetAt(target, epochMs), ":");
            case "z":
                return "zone" in target
                    ? zoneAbbreviation(target.zone, epochMs, locale)
                    : offsetLabel(target.offsetMinutes);
            default:
                return match;
        }
    });
};

const DATE_PARTS: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "long",
    year: "numeric",
};

const TIME_PARTS: Intl.DateTimeFormatOptions = {
    hour: "numeric",
    minute: "2-digit",
};

const SECONDS_PART: Intl.DateTimeFormatOptions = { second: "2-digit" };

type PresetKey = Exclude<TimestampPreset, "calendar">;

/**
 * Presets are `Intl` option sets wherever ICU honours them, which keeps the output
 * adaptive to the reader's locale. The two abbreviated dates are assembled from
 * tokens instead, because `en-AU` resolves a short month back to a long one.
 */
const PRESETS: Record<
    PresetKey,
    { options: Intl.DateTimeFormatOptions } | { pattern: string }
> = {
    date: { options: DATE_PARTS },
    dateShort: { pattern: "D MMM YYYY" },
    dateLong: { options: { weekday: "long", ...DATE_PARTS } },
    dayMonth: { options: { day: "numeric", month: "long" } },
    dayMonthShort: { pattern: "D MMM" },
    weekday: { options: NAME_OPTIONS.weekdayLong },
    time: { options: TIME_PARTS },
    timeSeconds: { options: { ...TIME_PARTS, ...SECONDS_PART } },
    dateTime: { options: { ...DATE_PARTS, ...TIME_PARTS } },
    dateTimeSeconds: {
        options: { ...DATE_PARTS, ...TIME_PARTS, ...SECONDS_PART },
    },
    full: {
        options: {
            weekday: "long",
            ...DATE_PARTS,
            ...TIME_PARTS,
            ...SECONDS_PART,
        },
    },
};

const applyPreset = (
    epochMs: number,
    target: ZoneTarget,
    preset: PresetKey,
    locale: string,
    display?: TimestampDisplayFormats,
) => {
    if (display) {
        const time = display.timeFormat;
        const seconds = time.replace("mm", "mm:ss");
        const patterns: Partial<Record<PresetKey, string>> = {
            date: display.dateFormat,
            time,
            timeSeconds: seconds,
            dateTime: `${display.dateFormat}, ${time}`,
            dateTimeSeconds: `${display.dateFormat}, ${seconds}`,
            full: `dddd, ${display.dateFormat}, ${seconds}`,
        };
        const pattern = patterns[preset];
        if (pattern) return formatWithTokens(epochMs, target, pattern, locale);
    }
    const definition = PRESETS[preset];

    return "pattern" in definition
        ? formatWithTokens(epochMs, target, definition.pattern, locale)
        : withOptions(epochMs, target, definition.options, locale, preset);
};

/**
 * Contextual phrasing that leans on what the reader already knows: a time for
 * today, a weekday within the current week, and progressively more detail the
 * further away the date sits. All boundaries are evaluated at the target rather
 * than on the machine clock, so they stay correct across zones.
 */
const formatCalendar = (
    epochMs: number,
    target: ZoneTarget,
    locale: string,
    now: number,
    hasTime: boolean,
    display?: TimestampDisplayFormats,
) => {
    const day = civilDayNumber(civilPartsAt(target, epochMs));
    const reference = civilPartsAt(target, now);
    const today = civilDayNumber(reference);

    // A value with no time of day would otherwise be announced as "Today, 12:00 am".
    const named = (label: string) =>
        hasTime
            ? `${label}, ${applyPreset(epochMs, target, "time", locale, display)}`
            : label;

    if (day === today) {
        return named("Today");
    }

    if (day === today - 1) {
        return named("Yesterday");
    }

    if (day === today + 1) {
        return named("Tomorrow");
    }

    const weekStart = today - weekdayOf(today);

    // Naming a weekday is only unambiguous within the current week, and the
    // parenthesised date settles which one regardless.
    if (day >= weekStart && day < weekStart + 7) {
        return `This ${applyPreset(epochMs, target, "weekday", locale)} (${applyPreset(epochMs, target, "dayMonthShort", locale)})`;
    }

    return applyPreset(
        epochMs,
        target,
        civilPartsAt(target, epochMs).year === reference.year
            ? "dayMonth"
            : "dateShort",
        locale,
    );
};

export interface FormatOptions {
    target: ZoneTarget;
    /**
     * A Day.js-style token pattern or explicit `Intl` options. Takes precedence
     * over `preset`.
     */
    format?: string | Intl.DateTimeFormatOptions;
    preset?: TimestampPreset;
    locale?: string;
    /** Numeric date and clock preferences for standard presets. Explicit formats still take precedence. */
    display?: TimestampDisplayFormats;
    /** Reference point for the `calendar` preset. */
    now?: number;
    /** Whether the value carries a time of day. Only the `calendar` preset cares. */
    hasTime?: boolean;
}

export const formatTimestamp = (
    epochMs: number,
    {
        target,
        format,
        preset = "dateTime",
        locale = DEFAULT_LOCALE,
        display,
        now,
        hasTime = true,
    }: FormatOptions,
): string => {
    if (typeof format === "string") {
        return formatWithTokens(epochMs, target, format, locale);
    }

    if (format) {
        return withOptions(
            epochMs,
            target,
            format,
            locale,
            JSON.stringify(format),
        );
    }

    return preset === "calendar"
        ? formatCalendar(
              epochMs,
              target,
              locale,
              now ?? Date.now(),
              hasTime,
              display,
          )
        : applyPreset(epochMs, target, preset, locale, display);
};

/** A value with no time of day has no time worth showing. */
export const defaultPresetFor = (kind: TemporalKind): TimestampPreset =>
    kind === "date" ? "date" : "dateTime";
