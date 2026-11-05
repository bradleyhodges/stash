import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

const moduleUrl = (path) =>
    new URL(`../../../../packages/${path}`, import.meta.url);
let state;
mock.module(moduleUrl("observability/server.ts"), {
    exports: {
        coreApplicationLogger: () => ({
            error: (event, details) => state.logs.push({ event, details }),
        }),
    },
});
mock.module(moduleUrl("database/drizzle/client.ts"), {
    exports: { getDatabase: () => ({}) },
});
mock.module(moduleUrl("database/drizzle/query.ts"), {
    exports: {
        sql: (text, ...values) => ({ text: text.join("?"), values }),
        queryOne: async () => ({ id: "admin", email: "private@example.com" }),
        queryRows: async (_queryDb, query) => {
            state.queries.push(query);
            if (
                state.persistenceError &&
                query.text.includes("status='failed'")
            )
                throw state.persistenceError;

            return [];
        },
    },
});
mock.module(moduleUrl("database/budget/read.ts"), {
    exports: { readBudgetPlan: async () => ({ entries: [] }) },
});
mock.module(moduleUrl("database/budget/schedule.ts"), {
    exports: { planOccurrences: () => [] },
});
mock.module(moduleUrl("database/calendar/holidays.ts"), {
    exports: { paymentDay: () => null },
});
mock.module(moduleUrl("database/income/rental-payment-read.ts"), {
    exports: { readRentalPaymentStatuses: async () => [] },
});
mock.module(moduleUrl("database/instance-config/index.ts"), {
    exports: { getInstanceConfig: async () => ({}) },
});
mock.module(moduleUrl("notifications/repository/spending.ts"), {
    exports: { largePurchases: async () => [] },
});
mock.module(moduleUrl("notifications/repository/delivery.ts"), {
    exports: {
        claimDelivery: async () => state.deliveries.shift() ?? null,
        claimSchedule: async () => {
            if (state.scheduleError) throw state.scheduleError;

            return null;
        },
        enqueueNotification: async () => true,
        finishDelivery: async (result) => {
            if (state.finishError) throw state.finishError;
            state.results.push(result);
        },
        pruneNotifications: async () => {},
    },
});
mock.module(moduleUrl("notifications/store.ts"), {
    exports: {
        configuration: async () => {
            if (state.configurationError) throw state.configurationError;

            return { config: {}, secrets: {} };
        },
        preference: async () => ({
            config: { email: ["pro_issue"], phone: "" },
        }),
        enabled: () => true,
        readDigest: async () => ({}),
        secretValue: () => "private-credential",
    },
});
mock.module(moduleUrl("notifications/secrets.ts"), {
    exports: { unseal: () => "" },
});
mock.module(moduleUrl("notifications/transport.ts"), {
    exports: { deliver: async () => ({ status: "accepted" }) },
});

const { deliverOne, runNotifications } = await import(
    "@repo/notifications/worker"
);
const signal = () => new AbortController().signal;
beforeEach(() => {
    state = { logs: [], queries: [], results: [], deliveries: [] };
});
/** A claimed notification exposes no destination or content in its diagnostic identity. */
const claimed = (event = "pro_issue") => ({
    id: "delivery-123",
    attempts: 2,
    user: "private-user",
    event,
    channel: "email",
    lease_token: "private-lease",
    payload: {
        title: "Private title",
        body: "Private notification body",
        path: "/budget",
    },
});

test("delivery configuration failures retain the real cause and existing deferral", async () => {
    state.deliveries.push(claimed());
    state.configurationError = new Error("configuration unavailable", {
        cause: Object.assign(new Error("database connection refused"), {
            code: "ECONNREFUSED",
        }),
    });
    assert.equal(await deliverOne(signal(), new Date()), "pending");
    assert.equal(state.results[0].code, "pro_notification_deferred");
    assert.equal(state.results[0].retrySeconds, 300);
    assert.equal(state.logs[0].event, "notification.failed");
    assert.equal(state.logs[0].details.error.cause.code, "ECONNREFUSED");
    assert.equal(state.logs[0].details.context.deliveryId, "delivery-123");
    assert.equal(state.logs[0].details.context.attempt, 2);
    assert.equal(state.logs[0].details.context.retryScheduled, true);
    assert.doesNotMatch(
        JSON.stringify(state.logs),
        /private-user|private-lease|Private notification body/,
    );
});

test("outcome persistence failures keep the accepted delivery identity and do not resend", async () => {
    state.deliveries.push(claimed("test"));
    state.finishError = new Error("delivery lease expired");
    let sends = 0;
    await assert.rejects(
        deliverOne(signal(), new Date(), async () => {
            sends++;

            return { status: "accepted" };
        }),
        state.finishError,
    );
    assert.equal(sends, 1);
    assert.equal(
        state.logs[0].details.operation,
        "notification.persist_delivery",
    );
    assert.equal(state.logs[0].details.context.outcome, "accepted");
    assert.equal(state.logs[0].details.context.retryScheduled, false);
});

test("schedule failures produce administrator diagnostics while the bounded worker completes", async () => {
    state.scheduleError = Object.assign(
        new Error("schedule table unavailable"),
        { code: "42P01" },
    );
    assert.deepEqual(await runNotifications(signal()), {
        scheduled: 0,
        processed: 0,
        accepted: 0,
        failed: 1,
    });
    assert.equal(state.logs[0].details.operation, "notification.schedule");
    assert.equal(state.logs[0].details.error.code, "42P01");
});

test("worker failure persistence cannot overwrite the original delivery error", async () => {
    state.deliveries.push(claimed("test"));
    state.finishError = new Error("outcome write failed");
    state.persistenceError = new Error("job status write failed");
    await assert.rejects(runNotifications(signal()), (error) => {
        assert.ok(error instanceof AggregateError);
        assert.deepEqual(error.errors, [
            state.finishError,
            state.persistenceError,
        ]);

        return true;
    });
    assert.ok(
        state.logs.some(
            (record) => record.details.operation === "notification.persist_job",
        ),
    );
});
