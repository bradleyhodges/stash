import assert from "node:assert/strict";
import { test } from "node:test";
import { pageCommit } from "../../app/cron/redbark/consumer/_lib/page.ts";
import { job } from "../../app/cron/redbark/consumer/_lib/planner.ts";

test("transaction ingestion retains merchant fields and unknown nested provider enrichment", () => {
    // Nested merchant data is a forward-compatibility fixture, not a claimed API field.
    const transaction = {
        id: "txn_merchant",
        object: "transaction",
        account: "acct_test",
        merchant_name: "Merchant Pty Ltd",
        merchant_category_code: "0742",
        reference: "REF-01",
        extended_description: "Merchant payment details",
        merchant: {
            website: "https://merchant.example",
            location: { city: "Perth" },
            identifiers: ["provider-1"],
        },
    };
    const spec = job(
        "list_transactions",
        {
            query: {
                account: "acct_test",
                from: "2026-01-01",
                to: "2026-10-08",
            },
        },
        "transaction",
        "acct_test",
    );
    const result = pageCommit(
        { spec, state: {}, pages: 0 },
        { object: "list", data: [transaction], next_page_url: null },
        { truncated: false },
        new URL("https://api.redbark.com/v2/transactions"),
        "2026-10-08T00:00:00Z",
    );
    assert.deepEqual(result.records[0].payload, transaction);
});

test("missing merchant information stays null instead of being inferred", () => {
    const transaction = {
        id: "txn_null",
        object: "transaction",
        account: "acct_test",
        merchant_name: null,
        merchant_category_code: null,
        description: "Transfer",
    };
    const spec = job(
        "list_transactions",
        {
            query: {
                account: "acct_test",
                from: "2026-01-01",
                to: "2026-10-08",
            },
        },
        "transaction",
        "acct_test",
    );
    const result = pageCommit(
        { spec, state: {}, pages: 0 },
        { object: "list", data: [transaction], next_page_url: null },
        { truncated: false },
        new URL("https://api.redbark.com/v2/transactions"),
        "2026-10-08T00:00:00Z",
    );
    assert.equal(result.records[0].payload.merchant_name, null);
    assert.equal(result.records[0].payload.merchant_category_code, null);
});
