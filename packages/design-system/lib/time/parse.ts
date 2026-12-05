import { anchorToZone, CANONICAL_ZONE, type CivilDateTime } from "./zone";

/**
 * How much zone information the caller actually gave us.
 *
 * - `instant` — the value pinned itself to a moment, either by carrying an offset
 *   or by arriving as a `Date` or epoch number.
 * - `floating` — a wall clock reading with no offset, anchored to the canonical zone.
 * - `date` — a calendar date with no time at all, anchored to canonical midnight.
 */
export type TemporalKind = "date" | "floating" | "instant";

/** Structural match for date wrappers such as Dayjs, so no library is needed here. */
export interface DateLike {
    toDate: () => Date;
}

export type TemporalInput =
    | string
    | number
    | Date
    | DateLike
    | null
    | undefined;

export interface ParsedTemporal {
    epochMs: number;
    kind: TemporalKind;
    /** Offset the source string carried, or `null` when it named none. */
    sourceOffsetMinutes: number | null;
}

// PostgreSQL also emits whole-hour offsets without minutes, such as +08.
const ISO_PATTERN =
    /^(\d{4,6})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}(?::?\d{2})?)?$/i;

/** Convert an explicit offset to signed minutes, including hour-only offsets. */
const parseOffset = (raw: string) => {
    if (raw.toUpperCase() === "Z") {
        return 0;
    }

    const sign = raw.startsWith("-") ? -1 : 1;
    const digits = raw.slice(1).replace(":", "");
    const hours = Number.parseInt(digits.slice(0, 2), 10);
    const minutes =
        digits.length === 4 ? Number.parseInt(digits.slice(2), 10) : 0;

    return sign * (hours * 60 + minutes);
};

const parseFraction = (raw: string | undefined) =>
    raw ? Number.parseInt(raw.slice(0, 3).padEnd(3, "0"), 10) : 0;

const isInRange = (civil: CivilDateTime) =>
    civil.month >= 1 &&
    civil.month <= 12 &&
    civil.day >= 1 &&
    civil.day <= 31 &&
    civil.hour <= 23 &&
    civil.minute <= 59 &&
    // Leap seconds occasionally show up in machine-generated timestamps.
    civil.second <= 60;

const fromInstant = (epochMs: number): ParsedTemporal | null =>
    Number.isFinite(epochMs)
        ? { epochMs, kind: "instant", sourceOffsetMinutes: null }
        : null;

const parseString = (value: string): ParsedTemporal | null => {
    const trimmed = value.trim();

    if (trimmed === "") {
        return null;
    }

    const match = ISO_PATTERN.exec(trimmed);

    if (!match) {
        // Non-ISO shapes such as RFC 2822 are rare but worth accepting. These are
        // resolved by the engine, which reads any unzoned reading as machine-local.
        return fromInstant(Date.parse(trimmed));
    }

    const [, year, month, day, hour, minute, second, fraction, offset] = match;

    const civil: CivilDateTime = {
        year: Number.parseInt(year, 10),
        month: Number.parseInt(month, 10),
        day: Number.parseInt(day, 10),
        hour: hour ? Number.parseInt(hour, 10) : 0,
        minute: minute ? Number.parseInt(minute, 10) : 0,
        second: second ? Number.parseInt(second, 10) : 0,
        millisecond: parseFraction(fraction),
    };

    if (!isInRange(civil)) {
        return null;
    }

    if (offset) {
        const sourceOffsetMinutes = parseOffset(offset);

        return {
            epochMs:
                Date.UTC(
                    civil.year,
                    civil.month - 1,
                    civil.day,
                    civil.hour,
                    civil.minute,
                    civil.second,
                    civil.millisecond,
                ) -
                sourceOffsetMinutes * 60_000,
            kind: "instant",
            sourceOffsetMinutes,
        };
    }

    return {
        epochMs: anchorToZone(civil, CANONICAL_ZONE),
        kind: hour ? "floating" : "date",
        sourceOffsetMinutes: null,
    };
};

/**
 * Resolves any supported input to an instant, recording how it got there.
 *
 * Returns `null` rather than throwing so callers can render a placeholder; a bad
 * timestamp should never take a page down.
 */
export const parseTemporal = (value: TemporalInput): ParsedTemporal | null => {
    if (value === null || value === undefined) {
        return null;
    }

    if (typeof value === "number") {
        return fromInstant(value);
    }

    if (typeof value === "string") {
        return parseString(value);
    }

    if (value instanceof Date) {
        return fromInstant(value.getTime());
    }

    if (typeof value.toDate === "function") {
        return fromInstant(value.toDate().getTime());
    }

    return null;
};

export const toIsoString = (epochMs: number): string =>
    new Date(epochMs).toISOString();
