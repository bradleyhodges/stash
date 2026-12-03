import type { PlanEntry } from "@repo/shared/budget/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    configuration: vi.fn(),
    preference: vi.fn(),
    instanceConfig: vi.fn(),
    readBudgetPlan: vi.fn(),
    readRentalPaymentStatuses: vi.fn(),
    claimSchedule: vi.fn(),
    claimDelivery: vi.fn(),
    enqueueNotification: vi.fn(),
    finishDelivery: vi.fn(),
    pruneNotifications: vi.fn(),
    deliver: vi.fn(),
    queryRows: vi.fn(),
    queryOne: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: () => ({}) }));
vi.mock("@repo/database/drizzle/query", async (original) => ({
    ...(await original<typeof import("@repo/database/drizzle/query")>()),
    queryRows: mocks.queryRows,
    queryOne: mocks.queryOne,
}));

import { PgDialect } from "@repo/database/drizzle/query";

vi.mock("@repo/database/budget/read", () => ({
    readBudgetPlan: mocks.readBudgetPlan,
}));
vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: mocks.instanceConfig,
}));
vi.mock("@repo/database/income/rental-payment-read", () => ({
    readRentalPaymentStatuses: mocks.readRentalPaymentStatuses,
}));
vi.mock("@repo/notifications/repository/delivery", () => ({
    claimSchedule: mocks.claimSchedule,
    claimDelivery: mocks.claimDelivery,
    enqueueNotification: mocks.enqueueNotification,
    finishDelivery: mocks.finishDelivery,
    pruneNotifications: mocks.pruneNotifications,
}));
vi.mock("@repo/notifications/store", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@repo/notifications/store")>()),
    configuration: mocks.configuration,
    preference: mocks.preference,
}));
vi.mock("@repo/notifications/transport", () => ({ deliver: mocks.deliver }));

vi.mock("@repo/notifications/secrets", async (original) => ({
    ...(await original<typeof import("@repo/notifications/secrets")>()),
    unseal: (value: string) => value,
}));

import { payloadSchema } from "@repo/notifications/message";
import {
    type ApplicationSettings,
    type NotificationPreferences,
    preferencesSchema,
    settingsSchema,
} from "@repo/notifications/schemas";
import { runNotifications } from "@repo/notifications/worker";

describe("missed rent notifications", () => {
    function queuedRent(key = "rent:2026-10-14") {
        mocks.claimDelivery.mockResolvedValueOnce({
            id: "delivery",
            user: "owner",
            channel: "email",
            event: "rent_overdue",
            dedupe_key: key,
            payload: {
                title: "Rent payments to review",
                body: "Review rent",
                path: "/income?section=rental",
            },
            device_id: null,
            lease_token: "lease",
            attempts: 1,
        });
    }
    it("requires an explicit channel opt-in", async () => {
        schedule({ email: [] });
        mocks.readRentalPaymentStatuses.mockResolvedValue([
            { status: "overdue" },
        ]);
        await runNotifications(signal(), now);
        expect(mocks.readRentalPaymentStatuses).not.toHaveBeenCalled();
        expect(mocks.enqueueNotification).not.toHaveBeenCalled();
    });
    it("uses one daily key and catches older outstanding rent", async () => {
        schedule({ email: ["rent_overdue"] });
        mocks.readRentalPaymentStatuses.mockResolvedValue([
            { status: "overdue", oldestUnpaidDue: "2024-01-01" },
        ]);
        await runNotifications(signal(), now);
        expect(mocks.enqueueNotification).toHaveBeenCalledWith(
            expect.objectContaining({
                user: "owner",
                event: "rent_overdue",
                key: "rent:2026-10-14",
                channel: "email",
                payload: expect.objectContaining({
                    path: "/income?section=rental",
                }),
            }),
        );
        expect(mocks.readRentalPaymentStatuses).toHaveBeenCalledWith(
            "owner",
            expect.objectContaining({
                now,
                timezone: "Australia/Perth",
                signal: expect.any(AbortSignal),
            }),
        );
    });
    it.each(["current", "setup_required", "review"])(
        "does not send while reconciliation is %s",
        async (status) => {
            schedule({ email: ["rent_overdue"] });
            mocks.readRentalPaymentStatuses.mockResolvedValue([{ status }]);
            await runNotifications(signal(), now);
            expect(mocks.enqueueNotification).not.toHaveBeenCalled();
        },
    );
    it("cancels a queued reminder after rent is paid or tracking is removed", async () => {
        settings({ email: ["rent_overdue"] });
        queuedRent();
        await runNotifications(signal(), now);
        expect(mocks.deliver).not.toHaveBeenCalled();
        expect(mocks.finishDelivery).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "cancelled",
                code: "rent_no_longer_overdue",
            }),
        );
    });
    it("rechecks current personal timezone before sending an overdue reminder", async () => {
        settings({ email: ["rent_overdue"], timezone: "Pacific/Honolulu" });
        queuedRent("rent:2026-10-13");
        mocks.readRentalPaymentStatuses.mockResolvedValue([
            { status: "overdue" },
        ]);
        expect((await runNotifications(signal(), now)).accepted).toBe(1);
        expect(mocks.readRentalPaymentStatuses).toHaveBeenCalledWith(
            "owner",
            expect.objectContaining({ timezone: "Pacific/Honolulu" }),
        );
    });
    it.each([
        "rent:2026-10-13",
        "rent:2026-10-13:device",
        "rent:2026-10-15",
        "invalid",
    ])("cancels reminders outside the current local day (%s)", async (key) => {
        settings({ email: ["rent_overdue"] });
        queuedRent(key);
        mocks.readRentalPaymentStatuses.mockResolvedValue([
            { status: "overdue" },
        ]);
        await runNotifications(signal(), now);
        expect(mocks.deliver).not.toHaveBeenCalled();
        expect(mocks.readRentalPaymentStatuses).not.toHaveBeenCalled();
        expect(mocks.finishDelivery).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "cancelled",
                code: "rent_reminder_expired",
            }),
        );
    });
    it("defers delivery on a failed rent read and does not send stale claims", async () => {
        settings({ email: ["rent_overdue"] });
        queuedRent();
        mocks.readRentalPaymentStatuses.mockRejectedValue(
            new Error("database_unavailable"),
        );
        await runNotifications(signal(), now);
        expect(mocks.deliver).not.toHaveBeenCalled();
        expect(mocks.finishDelivery).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "pending",
                code: "rent_status_unavailable",
                retrySeconds: 300,
            }),
        );
    });
    it("defers an already queued reminder while a source sync or reversal needs review", async () => {
        settings({ email: ["rent_overdue"] });
        queuedRent();
        mocks.readRentalPaymentStatuses.mockResolvedValue([
            { status: "review", overdue: 500 },
        ]);
        await runNotifications(signal(), now);
        expect(mocks.deliver).not.toHaveBeenCalled();
        expect(mocks.finishDelivery).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "pending",
                code: "rent_status_unavailable",
                retrySeconds: 300,
            }),
        );
    });
    it("keeps scheduler failures visible and queues nothing after a failed read", async () => {
        schedule({ email: ["rent_overdue"] });
        mocks.readRentalPaymentStatuses.mockRejectedValue(
            new Error("database_unavailable"),
        );
        const result = await runNotifications(signal(), now);
        expect(result.failed).toBe(1);
        expect(mocks.enqueueNotification).not.toHaveBeenCalled();
    });
});

const now = new Date("2026-10-14T02:00:00Z");
const signal = () => new AbortController().signal;
function entry(overrides: Partial<PlanEntry> = {}): PlanEntry {
    return {
        id: "budget:bill",
        sourceId: "bill",
        source: "budget",
        name: "Electricity",
        detail: "",
        href: "/budget#bill",
        direction: "expense",
        currency: "AUD",
        amount: 100,
        frequency: "month",
        monthlyAmount: 100,
        startDate: null,
        endDate: null,
        active: true,
        schedule: {
            kind: "monthly",
            anchor: "2026-10-16",
            months: 1,
            days: [16],
        },
        issue: null,
        ...overrides,
    };
}
function settings(
    prefs: Partial<NotificationPreferences> = {},
    app: Partial<ApplicationSettings> = {},
) {
    const config = preferencesSchema.parse({ email: ["bill_due"], ...prefs });
    mocks.configuration.mockResolvedValue({
        config: settingsSchema.parse({
            applicationUrl: "https://stash.example.com",
            emailEnabled: true,
            digestEnabled: true,
            ...app,
        }),
        secrets: {},
        version: 1,
    });
    mocks.preference.mockResolvedValue({ config, version: 1, webhook: null });

    return config;
}
function schedule(
    prefs?: Partial<NotificationPreferences>,
    app?: Partial<ApplicationSettings>,
) {
    mocks.claimSchedule.mockResolvedValueOnce({
        user: "owner",
        config: settings(prefs, app),
        enabled_at: "2026-10-01T00:00:00Z",
    });
}
function queuedBill() {
    mocks.claimDelivery.mockResolvedValueOnce({
        id: "delivery",
        user: "owner",
        channel: "email",
        event: "bill_due",
        dedupe_key: "bills:2026-10-14",
        payload: {
            title: "Bills coming up",
            body: "Review your bills",
            path: "/bills",
        },
        device_id: null,
        lease_token: "lease",
        attempts: 1,
    });
}

beforeEach(() => {
    vi.resetAllMocks();
    mocks.instanceConfig.mockResolvedValue({ country: "AU", region: "WA" });
    mocks.claimSchedule.mockResolvedValue(null);
    mocks.claimDelivery.mockResolvedValue(null);
    mocks.readBudgetPlan.mockResolvedValue({ entries: [entry()] });
    mocks.readRentalPaymentStatuses.mockResolvedValue([]);
    mocks.deliver.mockResolvedValue({ status: "accepted", provider: "test" });
    mocks.queryOne.mockResolvedValue({ email: "owner@example.test" });
    mocks.queryRows.mockImplementation(async (_db, statement) => {
        const query = new PgDialect().sqlToQuery(statement);

        return query.sql.includes("select id from stash.push_subscription")
            ? [{ id: "device" }]
            : [];
    });
    settings();
});

describe("upcoming payment scheduling", () => {
    it("disabling the digest suppresses monthly work while preserving upcoming bills", async () => {
        schedule(
            { email: ["bill_due", "monthly_digest"] },
            { digestEnabled: false },
        );
        mocks.readBudgetPlan.mockResolvedValue({
            entries: [entry({ notifyUpcomingPayments: true })],
        });
        await runNotifications(signal(), now);
        expect(mocks.enqueueNotification).toHaveBeenCalledOnce();
        expect(mocks.enqueueNotification).toHaveBeenCalledWith(
            expect.objectContaining({ event: "bill_due" }),
        );
    });
    it("cancels a previously queued digest after the global switch is turned off", async () => {
        settings({ email: ["monthly_digest"] }, { digestEnabled: false });
        mocks.claimDelivery.mockResolvedValueOnce({
            id: "digest",
            user: "owner",
            channel: "email",
            event: "monthly_digest",
            dedupe_key: "digest:2026-09-01",
            payload: {},
            device_id: null,
            lease_token: "lease",
            attempts: 1,
        });
        await runNotifications(signal(), now);
        expect(mocks.deliver).not.toHaveBeenCalled();
        expect(mocks.finishDelivery).toHaveBeenCalledWith(
            expect.objectContaining({
                id: "digest",
                status: "cancelled",
                code: "notifications_disabled",
            }),
        );
    });
    it.each([undefined, false])(
        "requires explicit opt-in, including legacy items (%s)",
        async (notifyUpcomingPayments) => {
            schedule();
            mocks.readBudgetPlan.mockResolvedValue({
                entries: [entry({ notifyUpcomingPayments })],
            });

            await runNotifications(signal(), now);

            expect(mocks.enqueueNotification).not.toHaveBeenCalled();
        },
    );

    it("can remind for an opted-in expense hidden from the bills calendar", async () => {
        schedule();
        mocks.readBudgetPlan.mockResolvedValue({
            entries: [
                entry({
                    notifyUpcomingPayments: true,
                    showInBillsCalendar: false,
                }),
            ],
        });

        await runNotifications(signal(), now);

        expect(mocks.enqueueNotification).toHaveBeenCalledOnce();
        expect(mocks.enqueueNotification).toHaveBeenCalledWith(
            expect.objectContaining({
                user: "owner",
                channel: "email",
                event: "bill_due",
                key: "bills:2026-10-14",
                payload: expect.objectContaining({
                    path: "/budget",
                    body: expect.stringContaining("Check Budget"),
                }),
            }),
        );
        expect(
            payloadSchema.safeParse(
                mocks.enqueueNotification.mock.calls[0][0].payload,
            ).success,
        ).toBe(true);
    });

    it.each([
        { visibility: [true], path: "/bills", label: "Bills" },
        { visibility: [true, false], path: "/budget", label: "Budget" },
    ])(
        "links $visibility reminders to a page showing every payment",
        async ({ visibility, path, label }) => {
            schedule();
            mocks.readBudgetPlan.mockResolvedValue({
                entries: visibility.map((showInBillsCalendar, index) =>
                    entry({
                        id: `budget:bill-${index}`,
                        sourceId: `bill-${index}`,
                        notifyUpcomingPayments: true,
                        showInBillsCalendar,
                    }),
                ),
            });
            await runNotifications(signal(), now);
            expect(mocks.enqueueNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    payload: expect.objectContaining({
                        path,
                        body: expect.stringContaining(`Check ${label}`),
                    }),
                }),
            );
        },
    );

    it("supports an opted-in income payment", async () => {
        schedule();
        mocks.readBudgetPlan.mockResolvedValue({
            entries: [
                entry({ direction: "income", notifyUpcomingPayments: true }),
            ],
        });

        await runNotifications(signal(), now);

        expect(mocks.enqueueNotification).toHaveBeenCalledWith(
            expect.objectContaining({
                event: "bill_due",
                payload: expect.objectContaining({
                    title: "Payments coming up",
                }),
            }),
        );
    });

    it("uses only enabled channels selected in notification settings", async () => {
        schedule(
            {
                email: [],
                push: ["bill_due"],
                discord: ["bill_due"],
                sms: ["bill_due"],
                phone: "+61412345678",
            },
            { pushEnabled: true, discordEnabled: false, smsEnabled: true },
        );
        mocks.readBudgetPlan.mockResolvedValue({
            entries: [entry({ notifyUpcomingPayments: true })],
        });

        await runNotifications(signal(), now);

        expect(
            mocks.enqueueNotification.mock.calls.map(([input]) => [
                input.channel,
                input.key,
            ]),
        ).toEqual([
            ["push", "bills:2026-10-14:device"],
            ["sms", "bills:2026-10-14"],
        ]);
    });

    it("does not read the plan or queue reminders when no channels are selected", async () => {
        schedule({ email: [] });

        await runNotifications(signal(), now);

        expect(mocks.readBudgetPlan).not.toHaveBeenCalled();
        expect(mocks.enqueueNotification).not.toHaveBeenCalled();
    });

    it.each([
        { day: 13, expected: 0 },
        { day: 14, expected: 1 },
        { day: 16, expected: 1 },
        { day: 17, expected: 0 },
    ])(
        "uses the inclusive local-date lead window for day $day",
        async ({ day, expected }) => {
            schedule({ billLeadDays: 2, timezone: "Pacific/Honolulu" });
            mocks.readBudgetPlan.mockResolvedValue({
                entries: [
                    entry({
                        notifyUpcomingPayments: true,
                        schedule: {
                            kind: "monthly",
                            anchor: `2026-10-${day}`,
                            months: 1,
                            days: [day],
                        },
                    }),
                ],
            });

            await runNotifications(signal(), new Date("2026-10-15T08:00:00Z"));

            expect(mocks.readBudgetPlan).toHaveBeenCalledWith(
                "owner",
                "2026-10-14",
                expect.anything(),
                expect.any(AbortSignal),
            );
            expect(mocks.enqueueNotification).toHaveBeenCalledTimes(expected);
        },
    );

    it("honours a same-day reminder preference", async () => {
        schedule({ billLeadDays: 0 });
        mocks.readBudgetPlan.mockResolvedValue({
            entries: [entry({ notifyUpcomingPayments: true })],
        });

        await runNotifications(signal(), now);

        expect(mocks.enqueueNotification).not.toHaveBeenCalled();
    });
});

describe("queued upcoming payment reminders", () => {
    it("never contacts a provider when the current budget cannot be checked", async () => {
        queuedBill();
        mocks.readBudgetPlan.mockRejectedValue(new Error("Budget unavailable"));

        const result = await runNotifications(signal(), now);

        expect(mocks.deliver).not.toHaveBeenCalled();
        expect(mocks.finishDelivery).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "failed",
                code: "delivery_configuration_invalid",
            }),
        );
        expect(result).toMatchObject({ processed: 1, accepted: 0, failed: 1 });
    });

    it.each([undefined, false])(
        "cancels a queued reminder after its item opts out (%s)",
        async (notifyUpcomingPayments) => {
            queuedBill();
            mocks.readBudgetPlan.mockResolvedValue({
                entries: [entry({ notifyUpcomingPayments })],
            });

            const result = await runNotifications(signal(), now);

            expect(mocks.deliver).not.toHaveBeenCalled();
            expect(mocks.finishDelivery).toHaveBeenCalledWith(
                expect.objectContaining({
                    status: "cancelled",
                    code: "bill_reminders_disabled",
                }),
            );
            expect(result).toMatchObject({
                processed: 1,
                accepted: 0,
                failed: 0,
            });
        },
    );

    it("rechecks the current reminder window before delivery", async () => {
        queuedBill();
        settings({ billLeadDays: 0 });
        mocks.readBudgetPlan.mockResolvedValue({
            entries: [entry({ notifyUpcomingPayments: true })],
        });

        await runNotifications(signal(), now);

        expect(mocks.deliver).not.toHaveBeenCalled();
        expect(mocks.finishDelivery).toHaveBeenCalledWith(
            expect.objectContaining({ status: "cancelled" }),
        );
    });

    it("delivers an eligible hidden expense using current personal timezone settings", async () => {
        queuedBill();
        settings({ billLeadDays: 0, timezone: "Pacific/Honolulu" });
        mocks.readBudgetPlan.mockResolvedValue({
            entries: [
                entry({
                    notifyUpcomingPayments: true,
                    showInBillsCalendar: false,
                }),
            ],
        });

        const result = await runNotifications(
            signal(),
            new Date("2026-10-17T08:00:00Z"),
        );

        expect(mocks.readBudgetPlan).toHaveBeenCalledWith(
            "owner",
            "2026-10-16",
            expect.anything(),
            expect.any(AbortSignal),
        );
        expect(mocks.deliver).toHaveBeenCalledOnce();
        expect(result.accepted).toBe(1);
    });

    it.each(["personal", "application"])(
        "cancels queued reminders when %s channel settings are disabled",
        async (setting) => {
            queuedBill();
            settings(
                setting === "personal" ? { email: [] } : {},
                setting === "application" ? { emailEnabled: false } : {},
            );
            mocks.readBudgetPlan.mockResolvedValue({
                entries: [entry({ notifyUpcomingPayments: true })],
            });

            await runNotifications(signal(), now);

            expect(mocks.deliver).not.toHaveBeenCalled();
            expect(mocks.readBudgetPlan).not.toHaveBeenCalled();
            expect(mocks.finishDelivery).toHaveBeenCalledWith(
                expect.objectContaining({
                    status: "cancelled",
                    code: "notifications_disabled",
                }),
            );
        },
    );
});

describe("push subscription ownership and failure handling", () => {
    function queuedPush() {
        settings({}, { pushEnabled: true });
        mocks.claimDelivery.mockResolvedValueOnce({
            id: "delivery",
            user: "owner",
            channel: "push",
            event: "test",
            dedupe_key: "test:key",
            payload: {
                title: "Test",
                body: "Test",
                path: "/settings/notifications",
            },
            device_id: "device",
            lease_token: "lease",
            attempts: 1,
        });
        mocks.queryOne.mockResolvedValue({
            subscription: "private-subscription",
        });
    }
    it("scopes both the device lookup and expiry cleanup to the delivery owner", async () => {
        queuedPush();
        mocks.deliver.mockResolvedValue({
            status: "failed",
            code: "push_expired",
            expiredDevice: true,
        });
        await runNotifications(signal(), now);
        const read = new PgDialect().sqlToQuery(
            mocks.queryOne.mock.calls[0][1],
        );
        expect(read.sql).toContain('where "user"=$1 and id=$2');
        expect(read.params).toEqual(["owner", "device"]);
        const cleanup = mocks.queryRows.mock.calls
            .map(([, statement]) => new PgDialect().sqlToQuery(statement))
            .find((query) =>
                query.sql.startsWith("delete from stash.push_subscription"),
            );
        expect(cleanup?.sql).toContain('where id=$1 and "user"=$2');
        expect(cleanup?.sql).toContain("and subscription=$3");
        expect(cleanup?.params).toEqual([
            "device",
            "owner",
            "private-subscription",
        ]);
        expect(mocks.finishDelivery).toHaveBeenCalledWith(
            expect.objectContaining({
                id: "delivery",
                lease: "lease",
                status: "failed",
            }),
        );
    });
    it("retries expired-device cleanup without changing the durable delivery outcome", async () => {
        queuedPush();
        mocks.deliver.mockResolvedValue({
            status: "cancelled",
            expiredDevice: true,
        });
        let cleanupAttempts = 0;
        mocks.queryRows.mockImplementation(async (_db, statement) => {
            if (
                new PgDialect()
                    .sqlToQuery(statement)
                    .sql.startsWith("delete from stash.push_subscription")
            ) {
                cleanupAttempts++;
                throw new Error("cleanup unavailable");
            }

            return [];
        });
        await expect(runNotifications(signal(), now)).resolves.toEqual({
            scheduled: 0,
            processed: 1,
            accepted: 0,
            failed: 0,
        });
        expect(cleanupAttempts).toBe(2);
        expect(mocks.finishDelivery).toHaveBeenCalledOnce();
    });
    it("keeps accepted delivery counts when the device timestamp cannot be updated", async () => {
        queuedPush();
        mocks.deliver.mockResolvedValue({ status: "accepted" });
        mocks.queryRows.mockImplementation(async (_db, statement) => {
            if (
                new PgDialect()
                    .sqlToQuery(statement)
                    .sql.startsWith("update stash.push_subscription")
            )
                throw new Error("timestamp unavailable");

            return [];
        });
        await expect(runNotifications(signal(), now)).resolves.toEqual({
            scheduled: 0,
            processed: 1,
            accepted: 1,
            failed: 0,
        });
        expect(mocks.finishDelivery).toHaveBeenCalledOnce();
    });
});
