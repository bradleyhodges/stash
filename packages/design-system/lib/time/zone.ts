/**
 * Zone-aware primitives built on `Intl.DateTimeFormat`.
 *
 * Deliberately dependency-free: the design system carries no date library, and
 * offset arithmetic is cheap enough that adding one would not pay for itself.
 */

/** Zone that timestamps arriving without an offset are assumed to be recorded in. */
export const CANONICAL_ZONE = "Australia/Sydney";

export const UTC_ZONE = "UTC";

/**
 * Formatting locale. `en-AU` renders `1 September 2018` and lowercase `am`/`pm`,
 * and resolves Australian zone abbreviations such as `AEDT` and `AWST`.
 */
export const DEFAULT_LOCALE = "en-AU";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/**
 * Offsets and abbreviations are keyed per minute. Every IANA transition lands on
 * a whole minute, so the bucket is exact rather than merely close, while still
 * collapsing the repeated lookups a single rendered timestamp performs.
 */
const bucketOf = (epochMs: number) => Math.floor(epochMs / MINUTE_MS);

/**
 * Formatters are expensive to construct and few in number, so they are kept for
 * the life of the page. The derived caches are unbounded by nature and get
 * dropped wholesale once they grow past a size no real page should reach.
 */
const DERIVED_CACHE_LIMIT = 2_048;

const remember = <T>(cache: Map<string, T>, key: string, value: T) => {
    if (cache.size >= DERIVED_CACHE_LIMIT) {
        cache.clear();
    }

    cache.set(key, value);

    return value;
};

export interface CivilDateTime {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
    millisecond: number;
}

/**
 * `Date.UTC` maps years 0-99 onto 1900-1999, which would silently corrupt any
 * historic date.
 */
const utcFromCivil = (civil: CivilDateTime) => {
    const timestamp = Date.UTC(
        civil.year,
        civil.month - 1,
        civil.day,
        civil.hour,
        civil.minute,
        civil.second,
        civil.millisecond,
    );

    if (civil.year >= 0 && civil.year < 100) {
        const corrected = new Date(timestamp);
        corrected.setUTCFullYear(civil.year);

        return corrected.getTime();
    }

    return timestamp;
};

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

const partsFormatterFor = (zone: string) => {
    const existing = partsFormatters.get(zone);

    if (existing) {
        return existing;
    }

    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });

    partsFormatters.set(zone, formatter);

    return formatter;
};

/** Wall clock reading of an instant in a given zone. */
export const civilPartsIn = (zone: string, epochMs: number): CivilDateTime => {
    const parts = partsFormatterFor(zone).formatToParts(new Date(epochMs));

    const read = (type: Intl.DateTimeFormatPartTypes) => {
        const part = parts.find((candidate) => candidate.type === type);

        return part ? Number.parseInt(part.value, 10) : 0;
    };

    const hour = read("hour");

    return {
        year: read("year"),
        month: read("month"),
        day: read("day"),
        // Some engines report midnight as hour 24 rather than 0.
        hour: hour === 24 ? 0 : hour,
        minute: read("minute"),
        second: read("second"),
        millisecond: ((epochMs % 1000) + 1000) % 1000,
    };
};

const offsetCache = new Map<string, number>();

/** Minutes a zone sits ahead of UTC at a given instant, with UTC as the fallback. */
export const offsetMinutesAt = (zone: string, epochMs: number): number => {
    if (!isValidTimeZone(zone)) return 0;

    const key = `${zone}|${bucketOf(epochMs)}`;
    const cached = offsetCache.get(key);

    if (cached !== undefined) {
        return cached;
    }

    const civil = civilPartsIn(zone, epochMs);
    const asUtc = utcFromCivil({ ...civil, millisecond: 0 });
    const wholeSeconds = Math.floor(epochMs / 1000) * 1000;

    return remember(
        offsetCache,
        key,
        Math.round((asUtc - wholeSeconds) / MINUTE_MS),
    );
};

/**
 * Finds the instant at which a zone's wall clock reads the given civil time.
 *
 * The second pass is what makes daylight saving transitions come out right: the
 * offset in force at the guessed instant can differ from the one in force at the
 * answer. Times inside a spring-forward gap do not exist and resolve forward;
 * times inside an autumn overlap are ambiguous and resolve to the first pass.
 */
export const anchorToZone = (civil: CivilDateTime, zone: string): number => {
    const guess = utcFromCivil(civil);
    const firstOffset = offsetMinutesAt(zone, guess);
    const firstPass = guess - firstOffset * MINUTE_MS;
    const secondOffset = offsetMinutesAt(zone, firstPass);

    return secondOffset === firstOffset
        ? firstPass
        : guess - secondOffset * MINUTE_MS;
};

/** Days between the Unix epoch and a civil date, for same-day and same-week comparisons. */
export const civilDayNumber = (civil: CivilDateTime): number =>
    Math.floor(
        utcFromCivil({
            ...civil,
            hour: 0,
            minute: 0,
            second: 0,
            millisecond: 0,
        }) / DAY_MS,
    );

/** Day of the week for a day number, Sunday being 0. The epoch fell on a Thursday. */
export const weekdayOf = (dayNumber: number): number =>
    (((dayNumber + 4) % 7) + 7) % 7;

const abbreviationFormatters = new Map<string, Intl.DateTimeFormat>();
const abbreviationCache = new Map<string, string>();

const readAbbreviation = (locale: string, zone: string, epochMs: number) => {
    const key = `${locale}|${zone}`;
    let formatter = abbreviationFormatters.get(key);

    if (!formatter) {
        formatter = new Intl.DateTimeFormat(locale, {
            timeZone: zone,
            timeZoneName: "short",
        });

        abbreviationFormatters.set(key, formatter);
    }

    const part = formatter
        .formatToParts(new Date(epochMs))
        .find((candidate) => candidate.type === "timeZoneName");

    return part?.value ?? "";
};

const GMT_LIKE = /^(?:GMT|UTC)[+-]/;

/**
 * Short label for a zone, such as `AEDT` or `CDT`.
 *
 * A locale only knows abbreviations for the regions it cares about and falls back
 * to `GMT+8` for the rest, so American zones are resolved against `en-US` when the
 * primary locale gives up on them.
 */
export const zoneAbbreviation = (
    zone: string,
    epochMs: number,
    locale: string = DEFAULT_LOCALE,
): string => {
    const key = `${locale}|${zone}|${bucketOf(epochMs)}`;
    const cached = abbreviationCache.get(key);

    if (cached !== undefined) {
        return cached;
    }

    const primary = readAbbreviation(locale, zone, epochMs);

    if (!GMT_LIKE.test(primary)) {
        return remember(abbreviationCache, key, primary);
    }

    const fallback = readAbbreviation("en-US", zone, epochMs);

    return remember(
        abbreviationCache,
        key,
        GMT_LIKE.test(fallback) ? primary : fallback,
    );
};

const pad = (value: number) => value.toString().padStart(2, "0");

/** Label for a bare offset, used when a timestamp carries one without naming a zone. */
export const offsetLabel = (offsetMinutes: number): string => {
    if (offsetMinutes === 0) {
        return UTC_ZONE;
    }

    const magnitude = Math.abs(offsetMinutes);

    return `UTC${offsetMinutes < 0 ? "-" : "+"}${pad(Math.floor(magnitude / 60))}:${pad(magnitude % 60)}`;
};

const ZONE_PATTERN = /^[A-Za-z][A-Za-z0-9+_-]*(?:\/[A-Za-z0-9+_-]+)*$/;
const zoneValidity = new Map<string, boolean>();

/**
 * Guards anything that reaches `Intl.DateTimeFormat` as a `timeZone`, which throws
 * on values it does not recognise. Matters for the zone hint, which arrives from a
 * cookie and is therefore reader-controlled.
 */
export const isValidTimeZone = (
    zone: string | null | undefined,
): zone is string => {
    if (!zone || zone.length > 64 || !ZONE_PATTERN.test(zone)) {
        return false;
    }

    const cached = zoneValidity.get(zone);
    if (cached !== undefined) return cached;

    try {
        partsFormatterFor(zone);
        return remember(zoneValidity, zone, true);
    } catch {
        return remember(zoneValidity, zone, false);
    }
};

/** The zone the reader's device reports, or the canonical zone where unavailable. */
export const resolveViewerZone = (): string => {
    try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

        return isValidTimeZone(zone) ? zone : CANONICAL_ZONE;
    } catch {
        return CANONICAL_ZONE;
    }
};

/** Return the zone’s current numeric offset for filters that accept an ISO timestamp offset. */
export const getTimeZoneOffset = (timeZone: string): string => {
    if (!isValidTimeZone(timeZone)) return "Z";

    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        timeZoneName: "longOffset",
    });

    const offsetPart = formatter
        .formatToParts(new Date())
        .find((part) => part.type === "timeZoneName");

    if (!offsetPart) return "Z";

    const offset = offsetPart.value.replace("GMT", "");

    return offset || "Z";
};
