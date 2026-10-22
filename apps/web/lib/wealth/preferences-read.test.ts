import {
    closeNativeFixtures,
    nativeTableFixture,
} from "@repo/database/tests/native-table-fixture";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { readWealthPreferences } = await import(
    "@repo/database/wealth/preferences"
);
it("defaults to enabled when the owner has no preference row", async () => {
    const { db, calls } = await nativeTableFixture({
        user_preferences: [
            { user: "other", use_historical_loan_rate_scenarios: false },
        ],
    });
    expect(await readWealthPreferences("owner", db)).toEqual({
        useHistoricalRateScenarios: true,
    });
    expect(calls[0].params).toContain("owner");
    expect(calls[0].sql).toContain("use_historical_loan_rate_scenarios");
});
it.each([true, false])(
    "preserves an explicit saved value of %s",
    async (value) => {
        const { db } = await nativeTableFixture({
            user_preferences: [
                { user: "owner", use_historical_loan_rate_scenarios: value },
            ],
        });
        expect(await readWealthPreferences("owner", db)).toEqual({
            useHistoricalRateScenarios: value,
        });
    },
);
it("does not mistake a database failure for the enabled default", async () => {
    const { db } = await nativeTableFixture({}, "user_preferences");
    await expect(readWealthPreferences("owner", db)).rejects.toThrow(
        "database_XX000",
    );
});

afterEach(closeNativeFixtures);
