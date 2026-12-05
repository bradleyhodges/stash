import { describe, expect, it } from "vitest";

import {
    conversionRows,
    conversionTargets,
    shouldOfferConversion,
} from "./conversion";
import { describeElapsed } from "./elapsed";
import { formatTimestamp } from "./format";
import { parseTemporal } from "./parse";
import {
    CANONICAL_ZONE,
    civilDayNumber,
    getTimeZoneOffset,
    offsetMinutesAt,
    weekdayOf,
} from "./zone";

const PERTH = "Australia/Perth";
const BRISBANE = "Australia/Brisbane";
const CHICAGO = "America/Chicago";
const KOLKATA = "Asia/Kolkata";

describe("instance display formats", () => {
    const epoch = Date.parse("2026-10-23T10:05:09Z");
    const target = { zone: PERTH };
    const display = { dateFormat: "MM/DD/YYYY", timeFormat: "HH:mm" } as const;
    it("uses selected numeric dates and clocks without changing explicit formats", () => {
        expect(
            formatTimestamp(epoch, { target, preset: "date", display }),
        ).toBe("10/23/2026");
        expect(
            formatTimestamp(epoch, {
                target,
                preset: "dateTimeSeconds",
                display,
            }),
        ).toBe("10/23/2026, 18:05:09");
        expect(
            formatTimestamp(epoch, {
                target,
                preset: "time",
                display: { dateFormat: "DD/MM/YYYY", timeFormat: "h:mm a" },
            }),
        ).toBe("6:05 pm");
        expect(
            formatTimestamp(epoch, { target, preset: "dateShort", display }),
        ).toBe("23 Oct 2026");
        expect(
            formatTimestamp(epoch, { target, format: "YYYY-MM-DD", display }),
        ).toBe("2026-10-23");
        expect(
            formatTimestamp(epoch, {
                target,
                preset: "calendar",
                display,
                now: epoch,
            }),
        ).toBe("Today, 18:05");
        expect(formatTimestamp(epoch, { target, preset: "date" })).toBe(
            "23 October 2026",
        );
    });
    it("keeps time conversion dates and clocks consistent with the selected preferences", () => {
        const rows = conversionRows(
            {
                epochMs: epoch,
                kind: "instant",
                sourceOffsetMinutes: 0,
                viewerZone: PERTH,
                accountZone: null,
            },
            "en-AU",
            display,
        );
        expect(rows.find((row) => row.role === "viewer")).toMatchObject({
            date: "10/23/2026",
            time: "18:05:09",
        });
        expect(rows.find((row) => row.role === "source")).toMatchObject({
            date: "10/23/2026",
            time: "10:05:09",
        });
    });
});

/** Fails loudly rather than propagating a null through an assertion. */
const parsed = (value: string | number | Date) => {
    const result = parseTemporal(value);

    if (!result) {
        throw new Error(`expected ${String(value)} to parse`);
    }

    return result;
};

describe("parseTemporal", () => {
    it("reads a bare date as a calendar date carrying no offset", () => {
        expect(parsed("2000-02-19")).toMatchObject({
            kind: "date",
            sourceOffsetMinutes: null,
        });
    });

    it("reads midnight with no offset as a floating time, not a calendar date", () => {
        // ModifiedAt values legitimately land on midnight, so the time component
        // has to be taken at face value rather than guessed at.
        expect(parsed("2026-04-24T00:00:00")).toMatchObject({
            kind: "floating",
            sourceOffsetMinutes: null,
        });
    });

    it("reads a trailing offset as an instant and keeps the offset", () => {
        expect(parsed("2026-08-11T05:50:10-07:00")).toMatchObject({
            kind: "instant",
            sourceOffsetMinutes: -420,
        });

        expect(parsed("2018-09-10T00:00:00+10:00")).toMatchObject({
            kind: "instant",
            sourceOffsetMinutes: 600,
        });
    });

    it("treats Z as a zero offset", () => {
        expect(parsed("2026-08-11T05:50:10Z")).toMatchObject({
            kind: "instant",
            sourceOffsetMinutes: 0,
        });
    });

    it("accepts a space separator and fractional seconds", () => {
        expect(parsed("2026-04-01 18:12:03.243").kind).toBe("floating");
        expect(parsed("2026-04-01T18:12:03.243").epochMs % 1000).toBe(243);
    });

    it("preserves PostgreSQL hour-only offsets and truncates fractional seconds to milliseconds", () => {
        expect(parsed("2026-12-05 11:55:01.123456+08")).toEqual({
            epochMs: Date.parse("2026-12-05T03:55:01.123Z"),
            kind: "instant",
            sourceOffsetMinutes: 480,
        });

        expect(parsed("2026-12-04 19:55:01.12345-08")).toEqual({
            epochMs: Date.parse("2026-12-05T03:55:01.123Z"),
            kind: "instant",
            sourceOffsetMinutes: -480,
        });
    });

    it("reads dates and epoch numbers as instants with no stated offset", () => {
        expect(parsed(new Date(0))).toEqual({
            epochMs: 0,
            kind: "instant",
            sourceOffsetMinutes: null,
        });

        expect(parsed(1_700_000_000_000).kind).toBe("instant");
    });

    it("returns null rather than throwing on anything it cannot read", () => {
        for (const value of ["", "   ", "not a date", "2026-13-01", null]) {
            expect(parseTemporal(value)).toBeNull();
        }
    });
});

describe("offsetMinutesAt", () => {
    it("uses UTC when a zone is not recognised", () => {
        expect(offsetMinutesAt("Invalid/Zone", Date.UTC(2026, 0, 15))).toBe(0);
    });

    it("formats unsupported zone offsets as UTC", () => {
        expect(getTimeZoneOffset("Invalid/Zone")).toBe("Z");
    });
    it("tracks Sydney across daylight saving", () => {
        expect(offsetMinutesAt(CANONICAL_ZONE, Date.UTC(2026, 5, 19))).toBe(
            600,
        );
        expect(offsetMinutesAt(CANONICAL_ZONE, Date.UTC(2026, 0, 15))).toBe(
            660,
        );
    });

    it("handles zones that never shift, including half-hour offsets", () => {
        expect(offsetMinutesAt(PERTH, Date.UTC(2026, 0, 15))).toBe(480);
        expect(offsetMinutesAt(PERTH, Date.UTC(2026, 5, 19))).toBe(480);
        expect(offsetMinutesAt(KOLKATA, Date.UTC(2026, 0, 15))).toBe(330);
        expect(offsetMinutesAt("UTC", Date.UTC(2026, 0, 15))).toBe(0);
    });
});

describe("anchoring an unzoned reading to Sydney", () => {
    it("uses standard time in winter and daylight time in summer", () => {
        expect(parsed("2026-06-19T09:00:00").epochMs).toBe(
            Date.UTC(2026, 5, 18, 23, 0, 0),
        );

        expect(parsed("2026-01-15T09:00:00").epochMs).toBe(
            Date.UTC(2026, 0, 14, 22, 0, 0),
        );
    });

    it("resolves a reading inside the spring-forward gap to the following hour", () => {
        // Sydney skips 02:00 to 03:00 on 4 October 2026, so 02:30 never happens.
        const epochMs = parsed("2026-10-04T02:30:00").epochMs;

        expect(epochMs).toBe(Date.UTC(2026, 9, 3, 16, 30));
        expect(
            formatTimestamp(epochMs, {
                target: { zone: CANONICAL_ZONE },
                format: "HH:mm z",
            }),
        ).toBe("03:30 AEDT");
    });

    it("resolves an ambiguous reading in the autumn overlap to standard time", () => {
        // Sydney repeats 02:00 to 03:00 on 5 April 2026.
        const epochMs = parsed("2026-04-05T02:30:00").epochMs;

        expect(epochMs).toBe(Date.UTC(2026, 3, 4, 16, 30));
        expect(
            formatTimestamp(epochMs, {
                target: { zone: CANONICAL_ZONE },
                format: "HH:mm z",
            }),
        ).toBe("02:30 AEST");
    });

    it("round-trips every hour across both transitions", () => {
        for (const day of ["2026-10-04", "2026-04-05"]) {
            for (let hour = 0; hour < 24; hour++) {
                const value = `${day}T${hour.toString().padStart(2, "0")}:15:00`;
                const rendered = formatTimestamp(parsed(value).epochMs, {
                    target: { zone: CANONICAL_ZONE },
                    format: "YYYY-MM-DDTHH:mm:ss",
                });

                // The gap hour is the one reading that cannot come back unchanged.
                if (!(day === "2026-10-04" && hour === 2)) {
                    expect(rendered).toBe(value);
                }
            }
        }
    });
});

describe("civil day helpers", () => {
    it("counts the epoch as day zero, a Thursday", () => {
        const epoch = civilDayNumber({
            year: 1970,
            month: 1,
            day: 1,
            hour: 0,
            minute: 0,
            second: 0,
            millisecond: 0,
        });

        expect(epoch).toBe(0);
        expect(weekdayOf(epoch)).toBe(4);
    });
});

describe("conversionTargets", () => {
    const context = (overrides: {
        value: string;
        viewerZone: string;
        accountZone?: string | null;
    }) => {
        const { epochMs, kind, sourceOffsetMinutes } = parsed(overrides.value);

        return {
            epochMs,
            kind,
            sourceOffsetMinutes,
            viewerZone: overrides.viewerZone,
            accountZone: overrides.accountZone ?? null,
        };
    };

    it("offers nothing for a calendar date, wherever it is read", () => {
        for (const viewerZone of [CANONICAL_ZONE, PERTH, CHICAGO]) {
            const subject = context({ value: "2000-02-19", viewerZone });

            expect(conversionTargets(subject)).toHaveLength(1);
            expect(shouldOfferConversion(subject)).toBe(false);
        }
    });

    it("collapses rows that share an offset", () => {
        // Sydney reader, unzoned value: the canonical row would only repeat theirs.
        const subject = context({
            value: "2026-06-19T09:00:00",
            viewerZone: CANONICAL_ZONE,
        });

        expect(conversionTargets(subject).map((row) => row.role)).toEqual([
            "viewer",
            "utc",
        ]);
    });

    it("names the zone a value was recorded in when it stated no offset", () => {
        const subject = context({
            value: "2026-06-19T09:00:00",
            viewerZone: PERTH,
        });

        expect(conversionTargets(subject)).toMatchObject([
            { role: "viewer", qualifier: "Your computer", offsetMinutes: 480 },
            { role: "canonical", qualifier: "As recorded", offsetMinutes: 600 },
            { role: "utc", offsetMinutes: 0 },
        ]);
    });

    it("prefers the offset a value carried over the canonical zone", () => {
        const subject = context({
            value: "2026-08-11T05:50:10-07:00",
            viewerZone: CANONICAL_ZONE,
        });

        expect(conversionTargets(subject)).toMatchObject([
            { role: "viewer", offsetMinutes: 600 },
            { role: "source", qualifier: "As recorded", offsetMinutes: -420 },
            { role: "utc", offsetMinutes: 0 },
        ]);
    });

    it("keeps both reader rows even when the device and account agree", () => {
        const subject = context({
            value: "2026-06-19T09:00:00",
            viewerZone: PERTH,
            accountZone: PERTH,
        });

        expect(conversionTargets(subject).map((row) => row.role)).toEqual([
            "viewer",
            "account",
            "canonical",
            "utc",
        ]);
    });

    it("compares by offset, so Brisbane matches AEST but not AEDT", () => {
        const winter = context({
            value: "2026-06-19T09:00:00",
            viewerZone: BRISBANE,
        });

        const summer = context({
            value: "2026-01-15T09:00:00",
            viewerZone: BRISBANE,
        });

        expect(
            conversionTargets(winter).some((row) => row.role === "canonical"),
        ).toBe(false);

        expect(
            conversionTargets(summer).some((row) => row.role === "canonical"),
        ).toBe(true);
    });
});

describe("formatTimestamp", () => {
    const winter = parsed("2026-06-19T09:05:03").epochMs;
    const sydney = { target: { zone: CANONICAL_ZONE } };

    it("renders presets in Australian English", () => {
        expect(formatTimestamp(winter, { ...sydney, preset: "date" })).toBe(
            "19 June 2026",
        );

        expect(
            formatTimestamp(winter, { ...sydney, preset: "dateShort" }),
        ).toBe("19 Jun 2026");

        expect(formatTimestamp(winter, { ...sydney, preset: "time" })).toBe(
            "9:05 am",
        );
    });

    it("renders the same instant differently per zone", () => {
        expect(
            formatTimestamp(winter, {
                target: { zone: PERTH },
                preset: "time",
            }),
        ).toBe("7:05 am");

        expect(
            formatTimestamp(winter, {
                target: { zone: "UTC" },
                preset: "time",
            }),
        ).toBe("11:05 pm");
    });

    it("renders a bare offset without needing a zone to name it", () => {
        expect(
            formatTimestamp(winter, {
                target: { offsetMinutes: -420 },
                format: "HH:mm Z z",
            }),
        ).toBe("16:05 -07:00 UTC-07:00");
    });

    it("supports Day.js style token patterns", () => {
        expect(
            formatTimestamp(winter, { ...sydney, format: "D MMMM YYYY" }),
        ).toBe("19 June 2026");

        expect(
            formatTimestamp(winter, {
                ...sydney,
                format: "dddd D MMM YY, h:mm:ss A",
            }),
        ).toBe("Friday 19 Jun 26, 9:05:03 AM");

        expect(
            formatTimestamp(winter, { ...sydney, format: "HH:mm ZZ z" }),
        ).toBe("09:05 +1000 AEST");
    });

    it("passes square-bracketed text through untouched", () => {
        expect(
            formatTimestamp(winter, {
                ...sydney,
                format: "[on] D MMMM [at] h:mma",
            }),
        ).toBe("on 19 June at 9:05am");
    });

    it("accepts explicit Intl options", () => {
        expect(
            formatTimestamp(winter, {
                ...sydney,
                format: { year: "numeric", month: "2-digit", day: "2-digit" },
            }),
        ).toBe("19/06/2026");
    });

    it("omits the time from a calendar preset when there is none to show", () => {
        const now = parsed("2026-06-19T15:00:00").epochMs;

        expect(
            formatTimestamp(winter, { ...sydney, preset: "calendar", now }),
        ).toBe("Today, 9:05 am");

        expect(
            formatTimestamp(winter, {
                ...sydney,
                preset: "calendar",
                now,
                hasTime: false,
            }),
        ).toBe("Today");
    });

    it("scales calendar phrasing with distance", () => {
        const now = parsed("2026-06-19T15:00:00").epochMs;

        const calendar = (value: string) =>
            formatTimestamp(parsed(value).epochMs, {
                ...sydney,
                preset: "calendar",
                now,
                hasTime: false,
            });

        expect(calendar("2026-06-18")).toBe("Yesterday");
        expect(calendar("2026-06-20")).toBe("Tomorrow");
        expect(calendar("2026-06-16")).toBe("This Tuesday (16 Jun)");
        expect(calendar("2026-09-01")).toBe("1 September");
        // Australian English abbreviates September to "Sept", not "Sep".
        expect(calendar("2025-09-01")).toBe("1 Sept 2025");
    });
});

describe("describeElapsed", () => {
    it("refreshes on the next count or unit change in either direction", () => {
        expect(describeElapsed(90_001, 0).ttl).toBe(2);
        expect(describeElapsed(54_010, 0).ttl).toBe(11);
        expect(describeElapsed(-53_990, 0).ttl).toBe(10);
        expect(describeElapsed(-90_000, 0).ttl).toBe(1);
    });
    const now = Date.UTC(2026, 7, 11, 6, 0, 0);

    const text = (epochMs: number) => describeElapsed(epochMs, now).text;

    it("reaches for the coarsest unit that still says something", () => {
        expect(text(Date.UTC(2018, 7, 11, 6))).toBe("8 years ago");
        expect(text(Date.UTC(2026, 4, 11, 6))).toBe("3 months ago");
        expect(text(Date.UTC(2026, 7, 4, 6))).toBe("last week");
        expect(text(Date.UTC(2026, 7, 10, 6))).toBe("yesterday");
        expect(text(Date.UTC(2026, 7, 11, 3))).toBe("3 hours ago");
        expect(text(now)).toBe("now");
    });

    it("describes the future too", () => {
        expect(text(Date.UTC(2027, 7, 11, 6))).toBe("next year");
        expect(text(Date.UTC(2026, 7, 12, 6))).toBe("tomorrow");
        expect(text(Date.UTC(2026, 10, 11, 6))).toBe("in 3 months");
    });

    it("sleeps only until the count would change", () => {
        const { ttl } = describeElapsed(Date.UTC(2026, 7, 11, 3), now);

        expect(ttl).toBeGreaterThan(0);
        expect(ttl).toBeLessThanOrEqual(60 * 60 * 1_000);
    });
});
