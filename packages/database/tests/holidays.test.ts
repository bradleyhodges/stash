import assert from "node:assert/strict";
import { test } from "node:test";
import Holidays from "date-holidays";
import { paymentDay } from "../calendar/holidays";
import {
    holidayLocations,
    validHolidayLocation,
} from "../instance-config/location";
import { instanceConfigSchema } from "../instance-config/schema";
import setupCountries from "../instance-config/setup-countries.json";

test("setup country labels match the calendar library's default locale", () => {
    assert.deepEqual(setupCountries, new Holidays().getCountries());
});

test("location catalogue covers every installed country, state and nested region", () => {
    const source = new Holidays();
    assert.equal(
        holidayLocations.length,
        Object.keys(source.getCountries()).length,
    );
    for (const location of holidayLocations) {
        assert.ok(validHolidayLocation(location.code, ""));

        // Case-only upstream renames can still use the original preference ID
        const codes = new Map(
            location.regions.map(({ code }) => [code.toUpperCase(), code]),
        );
        assert.equal(codes.size, location.regions.length);

        /** Verifies that a library region has an accepted persisted code. */
        const assertRegion = (region: string): void => {
            const persisted = codes.get(region.toUpperCase());
            assert.ok(persisted, `Missing region ${location.code}/${region}`);
            assert.ok(validHolidayLocation(location.code, persisted));
        };

        for (const state of Object.keys(
            source.getStates(location.code) || {},
        )) {
            assertRegion(state);
            for (const region of Object.keys(
                source.getRegions(location.code, state) || {},
            ))
                assertRegion(`${state}/${region}`);
        }
    }
});

test("case changes preserve stored locations and their regional holiday rules", () => {
    const locations = [
        { country: "CK", legacy: "Rarotonga", current: "RAROTONGA" },
        { country: "NZ", legacy: "CAN/Timaru", current: "CAN/TIMARU" },
    ];

    for (const { country, legacy, current } of locations) {
        assert.ok(validHolidayLocation(country, legacy));

        const rules = (value: string) => {
            const [state, region] = value.split("/");
            return new Holidays(
                { country, state, region },
                { timezone: "UTC", languages: "en", types: ["public", "bank"] },
            ).getHolidays(2026);
        };

        assert.deepEqual(rules(legacy), rules(current));
    }

    assert.ok(validHolidayLocation("NL", "LI"));
    assert.ok(validHolidayLocation("NL", "NB"));
});
test("location validation rejects unknown and mismatched regions without assuming a country", () => {
    assert.equal(paymentDay("2026-12-25", { country: "", region: "" }), null);
    assert.equal(
        instanceConfigSchema.safeParse({ country: "AU", region: "CA" }).success,
        false,
    );
    assert.equal(
        instanceConfigSchema.safeParse({ country: "", region: "WA" }).success,
        false,
    );
    assert.equal(
        instanceConfigSchema.safeParse({ country: "ZZ" }).success,
        false,
    );
    assert.ok(validHolidayLocation("US", "LA/NO"));
});
test("WA Christmas, weekend and observed Boxing Day advance to Tuesday", () => {
    const day = paymentDay("2026-12-25", { country: "AU", region: "WA" });
    assert.ok(
        day?.holidays.some((holiday) => holiday.name === "Christmas Day"),
    );
    assert.equal(day?.nextBusinessDay, "2026-12-29");
    assert.equal(
        paymentDay("2026-12-28", { country: "AU", region: "WA" })
            ?.nextBusinessDay,
        "2026-12-29",
    );
});
test("Western Australia Day is regional and ordinary weekdays stay unchanged", () => {
    assert.ok(
        paymentDay("2026-06-01", { country: "AU", region: "WA" })?.holidays
            .length,
    );
    assert.equal(
        paymentDay("2026-06-01", { country: "AU", region: "NSW" })?.holidays
            .length,
        0,
    );
    assert.equal(
        paymentDay("2026-10-21", { country: "AU", region: "WA" })
            ?.nextBusinessDay,
        "2026-10-21",
    );
});
test("regional weekends and cross-year closures are respected", () => {
    assert.equal(
        paymentDay("2026-10-23", { country: "SA", region: "" })?.weekend,
        true,
    );
    assert.equal(
        paymentDay("2027-01-01", { country: "US", region: "NY" })
            ?.nextBusinessDay,
        "2027-01-04",
    );
});
test("invalid dates fail explicitly and returned holiday data cannot mutate the cache", () => {
    for (const date of ["2026-02-30", "bad", "1969-12-31", "2080-01-01"])
        assert.throws(
            () => paymentDay(date, { country: "AU", region: "WA" }),
            RangeError,
        );
    const day = paymentDay("2026-12-25", { country: "AU", region: "WA" });
    assert.ok(day);
    day.holidays[0].name = "changed";
    assert.notEqual(
        paymentDay("2026-12-25", { country: "AU", region: "WA" })?.holidays[0]
            .name,
        "changed",
    );
});
