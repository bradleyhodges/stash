import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

import { usableAuthSecret } from "../secret";

test("auth rejects known placeholders while preserving generated secrets and legacy formats", () => {
    assert.equal(
        usableAuthSecret("build-only-not-a-deployment-secret-000000"),
        false,
    );
    assert.equal(usableAuthSecret("placeholder"), false);
    assert.equal(usableAuthSecret("test".repeat(8)), false);
    assert.equal(usableAuthSecret(randomBytes(32).toString("hex")), true);
    assert.equal(usableAuthSecret(randomBytes(32).toString("base64")), true);
    assert.equal(
        usableAuthSecret(
            "a legacy passphrase with a unique configuration format",
        ),
        true,
    );
});
