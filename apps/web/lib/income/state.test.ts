import { readIncomePage } from "@repo/database/income/state";
import { applyEnvironmentOverrides } from "@repo/database/instance-config/resolve";
import { instanceConfigFields } from "@repo/database/instance-config/schema";
import {
    closeNativeFixtures,
    nativeTableFixture,
} from "@repo/database/tests/native-table-fixture";
import { afterEach, expect, it, vi } from "vitest";

const config = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: config,
}));
afterEach(async () => {
    vi.unstubAllEnvs();
    await closeNativeFixtures();
});

it.each([
    {
        global: false,
        personal: true,
        override: undefined,
        available: false,
        enabled: false,
    },
    {
        global: true,
        personal: true,
        override: undefined,
        available: true,
        enabled: true,
    },
    {
        global: true,
        personal: false,
        override: undefined,
        available: true,
        enabled: false,
    },
    {
        global: true,
        personal: true,
        override: "false",
        available: false,
        enabled: false,
    },
    {
        global: false,
        personal: true,
        override: "true",
        available: true,
        enabled: true,
    },
])(
    "reports effective Stripe availability without losing saved data (%o)",
    async (scenario) => {
        vi.stubEnv("STASH_IS_STRIPE_API_ENABLED", scenario.override);
        const stored = instanceConfigFields.parse({
            is_stripe_api_enabled: scenario.global,
        });
        config.mockImplementation(async () =>
            applyEnvironmentOverrides(stored),
        );
        const { db, calls } = await nativeTableFixture({
            user_preferences: [
                {
                    user: "owner",
                    start_of_week: 1,
                    is_stripe_integration_enabled: scenario.personal,
                    stripe_api_key: "encrypted-fixture",
                },
            ],
            stripe_connection: [
                {
                    id: "00000000000000000000000001",
                    user: "owner",
                    remote_id: "acct_saved",
                    name: "Saved account",
                    livemode: true,
                    disabled_at: null,
                    last_success_at: "2026-10-02T11:00:00Z",
                    last_error_code: null,
                    failure_count: 0,
                    next_sync_at: null,
                    lease_until: null,
                },
            ],
        });
        const result = await readIncomePage(db, "owner", 1, 50);
        expect(result.preferences).toEqual({
            startOfWeek: 1,
            stripeAvailable: scenario.available,
            stripeEnabled: scenario.enabled,
            stripeHasKey: true,
        });
        expect(result.stripeConnections).toMatchObject([
            {
                id: "00000000000000000000000001",
                remoteId: "acct_saved",
                disabledAt: null,
            },
        ]);
        expect(JSON.stringify(result)).not.toContain("encrypted-fixture");
        expect(
            calls.every(({ sql }) => !/\b(update|delete|insert)\b/i.test(sql)),
        ).toBe(true);
    },
);
