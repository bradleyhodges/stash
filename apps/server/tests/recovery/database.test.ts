import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { restoreRecoveryDatabase } from "../../src/services/recovery/database.js";

test("configuration and preflight failures return static codes without opening an owner connection", async (t) => {
    const workingDirectory = await mkdtemp(
        join(tmpdir(), "stash-recovery-preflight-"),
    );
    t.after(() => rm(workingDirectory, { recursive: true, force: true }));
    const options = {
        workingDirectory,
        input: join(workingDirectory, "missing.dump"),
        env: {
            MIGRATION_DATABASE_URL:
                "postgres://owner:sensitive-password@127.0.0.1:1/unreachable",
        },
        expectedMigrations: [
            {
                name: "0001-local-postgres.sql",
                sha512: "a".repeat(128),
                sha256: "a".repeat(64),
            },
        ],
        signal: new AbortController().signal,
    };
    for (const changed of [
        { env: {} },
        {
            env: {
                MIGRATION_DATABASE_URL: `${options.env.MIGRATION_DATABASE_URL}?user=postgres`,
            },
        },
        { input: "relative.dump" },
        { timeoutMs: 0 },
        {
            env: {
                ...options.env,
                STASH_RECOVERY_DATABASE_MAX_BYTES: "Infinity",
            },
        },
        { env: { ...options.env, STASH_RECOVERY_DATABASE_MAX_BYTES: "0" } },
        { expectedMigrations: [] },
    ])
        await assert.rejects(
            restoreRecoveryDatabase({ ...options, ...changed }),
            { code: "invalid_configuration" },
        );

    const cancelled = new AbortController();
    cancelled.abort(new Error("Sensitive caller diagnostic"));
    await assert.rejects(
        restoreRecoveryDatabase({ ...options, signal: cancelled.signal }),
        {
            code: "cancelled",
            message: "Recovery database operation failed (cancelled)",
        },
    );
    await assert.rejects(restoreRecoveryDatabase(options), {
        code: "invalid_dump",
        message: "Recovery database operation failed (invalid_dump)",
    });
});
