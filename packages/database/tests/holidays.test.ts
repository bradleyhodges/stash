import assert from "node:assert/strict";
import { test } from "node:test";

import Holidays from "date-holidays";

import { paymentDay } from "../calendar/holidays";
import {
    holidayLocations,
    validHolidayLocation,
} from "../instance-config/location";
import { instanceConfigSchema } from "../instance-config/schema";

test("location catalogue covers every installed country, state and nested region", () => {
    const source = new Holidays();
    assert.equal(
        holidayLocations.length,
        Object.keys(source.getCountries()).length,
    );
    for (const location of holidayLocations) {
        assert.ok(validHolidayLocation(location.code, ""));
        for (const state of Object.keys(
            source.getStates(location.code) || {},
        )) {
            assert.ok(validHolidayLocation(location.code, state));
            for (const region of Object.keys(
                source.getRegions(location.code, state) || {},
            ))
                assert.ok(
                    validHolidayLocation(location.code, `${state}/${region}`),
                );
        }
    }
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
