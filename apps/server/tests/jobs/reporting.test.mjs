import assert from "node:assert/strict";
import { after, mock, test } from "node:test";

import { safeErrorDetails } from "@repo/observability/log-record";

const entries = [];
mock.module(
    new URL("../../../../packages/observability/server.ts", import.meta.url),
    {
        exports: {
            coreApplicationLogger: () => ({
                error: (event, details) => entries.push({ event, details }),
            }),
        },
    },
);
const { createJobFailureReporter } = await import(
    "../../src/jobs/reporting.ts"
);
after(() => mock.reset());

test("known provider keys are removed before message, stack and parameter bounds", () => {
    entries.length = 0;
    const key = "known-credential-with-a-long-secret-suffix";
    const failure = Object.assign(new Error(`${"x".repeat(1990)}${key}`), {
        stack: `${"x".repeat(7990)}${key}`,
        parameters: [`${"x".repeat(1990)}${key}`],
    });
    createJobFailureReporter("metal_price_refresh", { jobId: "metals" }, [key])(
        failure,
        { stage: "fetch" },
    );
    assert.doesNotMatch(JSON.stringify(entries), /known-cred/);
    assert.ok(JSON.stringify(entries).includes("[redacted]"));
});

test("job diagnostics retain cause, SQL and run context while removing configured credentials", () => {
    entries.length = 0;
    const key = "provider-fixture-secret";
    const databaseFailure = Object.assign(
        new Error(`commit failed with ${key}`),
        {
            code: "40001",
            detail: "Concurrent update to merchant revision",
            query: "update merchants set revision = $1",
            parameters: [7],
        },
    );
    const failure = new Error("database_operation_failed", {
        cause: databaseFailure,
    });
    const report = createJobFailureReporter(
        "merchant_enrichment",
        { jobId: "merchants", runId: "run-1" },
        [key],
    );
    report(failure, {
        merchantId: "merchant-1",
        stage: "identify",
        attempt: 2,
        action: "retry",
    });
    assert.equal(entries.length, 1);
    const { event, details } = entries[0];
    assert.equal(event, "jobs.failed");
    assert.equal(details.operation, "merchant_enrichment");
    assert.deepEqual(details.context, {
        jobId: "merchants",
        runId: "run-1",
        merchantId: "merchant-1",
        stage: "identify",
        attempt: 2,
        action: "retry",
    });
    assert.equal(details.error.cause.code, "40001");
    assert.equal(
        details.error.cause.detail,
        "Concurrent update to merchant revision",
    );
    assert.equal(
        details.error.cause.query,
        "update merchants set revision = $1",
    );
    assert.deepEqual(details.error.cause.parameters, [7]);
    assert.match(details.error.cause.stack, /commit failed/);
    assert.doesNotMatch(JSON.stringify(details), /provider-fixture-secret/);
    assert.equal(failure.cause, databaseFailure);
    assert.ok(databaseFailure.message.includes(key));
});

test("native JSON parser causes retain syntax diagnostics without quoting provider bodies", () => {
    for (const body of [
        "private-response-body",
        "private-response-body\nwith more data",
        'private "quoted value" data',
    ]) {
        let failure;
        try {
            JSON.parse(body);
        } catch (error) {
            failure = error;
        }
        const details = safeErrorDetails(
            new Error("provider_invalid_json", { cause: failure }),
        );
        assert.equal(details.error.cause.name, "SyntaxError");
        assert.match(details.error.cause.message, /Unexpected token/);
        assert.match(details.error.cause.stack, /SyntaxError/);
        assert.doesNotMatch(
            JSON.stringify(details),
            /private|quoted value|with more data/,
        );
    }
    const local = safeErrorDetails(
        Object.assign(new Error('constraint failed for "merchant_revision"'), {
            detail: 'Key "merchant_revision" conflicts',
        }),
    );
    assert.equal(
        local.error.message,
        'constraint failed for "merchant_revision"',
    );
    assert.equal(local.error.detail, 'Key "merchant_revision" conflicts');
});
