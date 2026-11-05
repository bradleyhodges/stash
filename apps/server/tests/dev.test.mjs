import assert from "node:assert/strict";
import { isAbsolute } from "node:path";
import { test } from "node:test";

import { developmentCommands } from "../scripts/dev.mjs";

test("Portless owns the public origin and core port; Next is private and receives no migration credentials", () => {
    const [core, web] = developmentCommands(
        {
            PORT: "4567",
            PORTLESS_URL: "https://web.stash.localhost",
            STASH_INSTANCE_URL: "http://localhost:6350",
            MIGRATION_DATABASE_URL: "owner-secret",
            STASH_INTEGRATION_ENCRYPTION_KEY: "legacy-secret",
            DATABASE_URL: "runtime-secret",
            STASH_ENCRYPTION_KEY: "shared-secret",
            AUTH_SECRET: "auth-secret",
        },
        "4568",
    );
    assert.equal(core.env.PORT, "4567");
    assert.equal(core.env.NEXT_ORIGIN, "http://127.0.0.1:4568");
    assert.equal(core.env.HOST, "127.0.0.1");
    for (const command of [core, web]) {
        assert.equal(
            command.env.STASH_INSTANCE_URL,
            "https://web.stash.localhost",
        );
        assert.equal(command.env.NEXTAUTH_URL, "https://web.stash.localhost");
        assert.equal(command.env.DATABASE_URL, "runtime-secret");
        assert.equal(command.env.AUTH_SECRET, "auth-secret");
        assert.ok(isAbsolute(command.cwd));
        assert.ok(isAbsolute(command.env.STASH_DATA_DIR));
        assert.ok(isAbsolute(command.env.STASH_STORAGE_DIR));
        assert.ok(isAbsolute(command.env.STASH_LOG_DIR));
    }
    assert.equal(core.env.MIGRATION_DATABASE_URL, "owner-secret");
    assert.equal(core.env.STASH_LOG_DIR, web.env.STASH_LOG_DIR);
    assert.equal(web.env.MIGRATION_DATABASE_URL, undefined);
    assert.equal(web.env.STASH_INTEGRATION_ENCRYPTION_KEY, undefined);
    assert.equal(web.env.PORT, "4568");
    assert.equal(web.env.HOST, "127.0.0.1");
    assert.ok(core.args.includes("--conditions=react-server"));
    assert.ok(!web.args.some((value) => value.includes("react-server")));
    assert.equal(
        core.env.STASH_WEB_DATABASE_APPLICATION_NAME,
        web.env.STASH_DATABASE_APPLICATION_NAME,
    );
});

test("development preserves explicit storage and refuses port collisions", () => {
    const [core, web] = developmentCommands(
        { STASH_DATA_DIR: ".data/custom", STASH_STORAGE_DIR: ".data/images" },
        "6351",
    );
    assert.equal(core.env.STASH_STORAGE_DIR, web.env.STASH_STORAGE_DIR);
    assert.equal(core.env.STASH_INSTANCE_URL, "http://localhost:6350");
    assert.throws(
        () => developmentCommands({ PORT: "6351" }, "6351"),
        /different ports/,
    );
});
