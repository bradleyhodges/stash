import assert from "node:assert/strict";
import { test } from "node:test";

import { notificationFailureDetails } from "../reporting";

test("notification database diagnostics retain causes but exclude delivery SQL, parameters and provider fields", () => {
    const cause = Object.assign(
        new Error("relation notification_delivery does not exist"),
        {
            code: "42P01",
            detail: "private-message",
            query: "select private-recipient",
            parameters: ["private-recipient", "private-message"],
        },
    );
    const error = Object.assign(
        new Error(
            "Failed query: insert private-message\nparams: private-recipient",
            { cause },
        ),
        {
            query: "insert private-message",
            params: ["private-recipient"],
            body: "provider-private-body",
        },
    );
    const details = notificationFailureDetails(error, {
        stage: "persist_delivery",
        deliveryId: "delivery-123",
        attempt: 4,
    });
    assert.equal(
        details.error?.message,
        "Notification database operation failed",
    );
    assert.equal(
        (details.error?.cause as { code: string } | undefined)?.code,
        "42P01",
    );
    assert.match(details.error?.stack ?? "", /reporting.test.ts/);
    assert.doesNotMatch(
        JSON.stringify(details),
        /private-recipient|private-message|provider-private-body/,
    );
});

test("notification diagnostics bound cyclic causes and redact destinations and supplied private values", () => {
    const error = new Error(
        "connection failed for alice@example.com +61400000000 https://discord.com/api/webhooks/private-token secret-value",
    );
    error.cause = error;
    const details = notificationFailureDetails(error, { stage: "transport" }, [
        "secret-value",
    ]);
    assert.doesNotMatch(
        JSON.stringify(details),
        /alice@example|61400000000|private-token|secret-value/,
    );
    assert.ok(JSON.stringify(details).length < 48000);
    assert.match(details.error?.message ?? "", /connection failed/);
});
