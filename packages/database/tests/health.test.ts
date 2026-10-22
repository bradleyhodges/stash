import assert from "node:assert/strict";
import { test } from "node:test";
import { healthAuthorized } from "../health";

test("readiness requires a configured secret and accepts bearer authentication", () => {
    const request = new Request("http://localhost/healthz", {
        headers: { authorization: "Bearer private-key" },
    });
    assert.equal(healthAuthorized(request, "private-key"), true);
    assert.equal(healthAuthorized(request, "another-key"), false);
    assert.equal(healthAuthorized(request, undefined), false);
    assert.equal(
        healthAuthorized(
            new Request("http://localhost/healthz"),
            "private-key",
        ),
        false,
    );
    assert.equal(
        healthAuthorized(
            new Request("http://localhost/healthz?authKey=private-key"),
            "private-key",
        ),
        true,
    );
});
