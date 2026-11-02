import assert from "node:assert/strict";
import { test } from "node:test";

import { wealthToday } from "../wealth/reporting-date";

test("wealth reporting date changes at Perth midnight across months and years", () => {
    assert.equal(wealthToday(new Date("2026-09-30T15:59:59Z")), "2026-09-30");
    assert.equal(wealthToday(new Date("2026-09-30T16:00:00Z")), "2026-10-01");
    assert.equal(wealthToday(new Date("2026-12-31T16:00:00Z")), "2027-01-01");
    assert.equal(wealthToday(new Date("2024-02-28T16:00:00Z")), "2024-02-29");
    assert.equal(wealthToday(new Date("2024-02-29T16:00:00Z")), "2024-03-01");
});
