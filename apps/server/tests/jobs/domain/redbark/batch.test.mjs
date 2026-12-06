import assert from "node:assert/strict";
import { test } from "node:test";

import { job } from "../../../../src/jobs/redbark/planner.ts";
import { consume } from "../../../../src/jobs/redbark/worker.ts";

test("large unpaginated responses checkpoint in bounded batches with fenced revisions", async () => {
    let completed = false;
    const commits = [];
    const spec = job("list_provider_categories", {}, "provider_category");
    const store = {
        async call(action, data) {
            if (action === "acquire") return { acquired: true };
            if (action === "next")
                return completed
                    ? {}
                    : {
                          task: {
                              id: "task",
                              spec,
                              state: {},
                              revision: 0,
                              attempts: 0,
                              pages: 0,
                          },
                          started_at: "2026-10-08T00:00:00Z",
                      };
            if (action === "commit") {
                commits.push(data);
                completed = data.complete;
            }

            return {};
        },
    };
    const client = {
        getMe: async () => ({
            id: "acc_test",
            object: "account",
            key: { scopes: ["data:read"] },
        }),
        requestWithResponse: async () => ({
            metadata: { truncated: false },
            data: {
                object: "list",
                next_page_url: null,
                data: Array.from({ length: 1200 }, (_, i) => ({
                    object: "provider_category",
                    provider: "cdr",
                    key: String(i),
                })),
            },
        }),
    };
    await consume({
        store,
        client,
        credentialId: "a".repeat(128),
        legacyCredentialId: "b".repeat(64),
        baseUrl: "https://api.redbark.com/v2",
        enqueue: false,
        signal: new AbortController().signal,
    });
    assert.deepEqual(
        commits.map((c) => c.records.length),
        [500, 500, 200],
    );
    assert.deepEqual(
        commits.map((c) => c.revision),
        [0, 1, 2],
    );
    assert.deepEqual(
        commits.map((c) => c.complete),
        [false, false, true],
    );
});
