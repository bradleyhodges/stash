import assert from "node:assert/strict";
import { test } from "node:test";

import { healthAuthorized } from "../health";

test("readiness requires a configured secret and accepts bearer authentication", () => {
    const request = new Request("http://localhost/health", {
        headers: { authorization: "Bearer private-key" },
    });
    assert.equal(healthAuthorized(request, "private-key"), true);
    assert.equal(healthAuthorized(request, "another-key"), false);
    assert.equal(healthAuthorized(request, undefined), false);
    assert.equal(
        healthAuthorized(new Request("http://localhost/health"), "private-key"),
        false,
    );
    assert.equal(
        healthAuthorized(
            new Request("http://localhost/health?authKey=private-key"),
            "private-key",
        ),
        false,
    );
    assert.equal(
        healthAuthorized(
            new Request("http://localhost/health", {
                headers: { authorization: "private-key" },
            }),
            "private-key",
        ),
        false,
    );
});
