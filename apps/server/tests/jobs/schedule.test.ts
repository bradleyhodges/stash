import assert from "node:assert/strict";
import { test } from "node:test";

import { nextOccurrence } from "../../src/jobs/schedule.js";

test("uses five-field schedules and preserves the selected timezone", () => {
    const after = new Date("2026-10-28T00:02:00Z");
    assert.equal(
        nextOccurrence("2-59/5 * * * *", "UTC", after).toISOString(),
        "2026-10-28T00:07:00.000Z",
    );
    assert.equal(
        nextOccurrence("0 9 * * *", "Australia/Perth", after).toISOString(),
        "2026-10-28T01:00:00.000Z",
    );
});
test("rejects seconds, presets, impossible dates and invalid timezones", () => {
    for (const [schedule, zone] of [
        ["* * * * * *", "UTC"],
        ["@daily", "UTC"],
        ["0 0 31 2 *", "UTC"],
        ["* * * * *", "bad/timezone"],
        ["* * * * *", ""],
    ] as const) {
        assert.throws(
            () => nextOccurrence(schedule, zone, new Date()),
            /schedule|timezone/i,
        );
    }
});
