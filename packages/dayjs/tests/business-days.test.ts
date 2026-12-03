import assert from "node:assert/strict";
import { test } from "node:test";

import dayjs from "dayjs";

import businessDaysPlugin from "../plugins/business-days-plugin.ts";

dayjs.extend(businessDaysPlugin, {
    holidayFormat: "YYYY-MM-DD",
    additionalWorkingDayFormat: "YYYY-MM-DD",
});

test("business-day searches pass extended holiday closures in both directions", () => {
    dayjs.setHolidays([
        "2026-12-21",
        "2026-12-22",
        "2026-12-23",
        "2026-12-24",
        "2026-12-25",
        "2026-12-28",
    ]);
    try {
        const before = dayjs("2026-12-18");
        const after = dayjs("2026-12-29");
        assert.equal(
            before.nextBusinessDay().format("YYYY-MM-DD"),
            "2026-12-29",
        );
        assert.equal(
            after.prevBusinessDay().format("YYYY-MM-DD"),
            "2026-12-18",
        );
        assert.equal(
            before.businessDaysAdd(2).format("YYYY-MM-DD"),
            "2026-12-30",
        );
        assert.equal(
            after.businessDaysSubtract(2).format("YYYY-MM-DD"),
            "2026-12-17",
        );
    } finally {
        dayjs.setHolidays([]);
    }
});

test("an exceptions-only calendar can find its working dates and report exhaustion", () => {
    const weekdays = dayjs.getWorkingWeekdays();
    dayjs.setWorkingWeekdays([]);
    try {
        dayjs.setAdditionalWorkingDays(["2027-01-16"]);
        const before = dayjs("2027-01-01");
        assert.equal(
            before.nextBusinessDay().format("YYYY-MM-DD"),
            "2027-01-16",
        );
        assert.equal(before.businessDaysInMonth().length, 1);
        assert.throws(() => before.businessDaysAdd(1.5), RangeError);

        dayjs.setAdditionalWorkingDays([]);
        assert.throws(() => before.nextBusinessDay(), RangeError);
    } finally {
        dayjs.setWorkingWeekdays(weekdays);
        dayjs.setAdditionalWorkingDays([]);
    }
});
