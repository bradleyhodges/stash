import assert from "node:assert/strict";
import { parse, resolve } from "node:path";
import { test } from "node:test";

import { buildInfo } from "../src/services/build-info.js";
import { servicePaths } from "../src/services/paths.js";

test("persistent roots cannot capture backups or overlap application state", () => {
    const data = resolve("temporary-instance-data");
    assert.deepEqual(servicePaths({ STASH_DATA_DIR: data }), {
        data,
        storage: resolve(data, "storage"),
        application: resolve(data, "application"),
        backups: resolve(data, "backups"),
    });
    for (const path of [
        data,
        resolve(data, "backups"),
        resolve(data, "backups/subdirectory"),
        resolve(data, "application"),
        parse(data).root,
    ])
        assert.throws(
            () =>
                servicePaths({ STASH_DATA_DIR: data, STASH_STORAGE_DIR: path }),
            /separate/,
        );
    assert.throws(() => servicePaths({ STASH_DATA_DIR: "" }), /Invalid/);
    assert.throws(
        () => servicePaths({ STASH_DATA_DIR: parse(data).root }),
        /separate/,
    );
    assert.throws(() => servicePaths({ STASH_STORAGE_DIR: " " }), /Invalid/);
    if (process.platform === "win32")
        assert.throws(
            () =>
                servicePaths({
                    STASH_DATA_DIR: data,
                    STASH_STORAGE_DIR: resolve(data, "BACKUPS"),
                }),
            /separate/,
        );
});

test("development metadata never substitutes an invented source revision", () => {
    assert.equal(buildInfo({}).commit, null);
    assert.equal(
        buildInfo({ STASH_SOURCE_COMMIT: "abcdef123" }).commit,
        "abcdef123",
    );
    assert.equal(
        buildInfo({ STASH_SOURCE_COMMIT: "secret-invalid-revision" }).commit,
        null,
    );
    assert.match(buildInfo({}).version, /^\d+\.\d+\.\d+/);
});
