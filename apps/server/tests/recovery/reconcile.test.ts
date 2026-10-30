import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { prepareRecoveryFiles } from "../../src/services/recovery/files.js";
import {
    reconcileRecoveryFiles,
    recoveryFileConfiguration,
} from "../../src/services/recovery/reconcile.js";

test("startup chooses the committed database state and refuses to guess during an outage", async (t) => {
    const base = await mkdtemp(join(tmpdir(), "stash-startup-recovery-"));
    t.after(() => rm(base, { recursive: true, force: true }));
    const env = {
        STASH_DATA_DIR: join(base, "data"),
        DATABASE_URL: "postgres://runtime@localhost/stash_reconcile_test",
    };
    const config = recoveryFileConfiguration(env);
    const source = join(base, "source");
    await mkdir(source);
    await writeFile(join(source, "image"), "restored");
    let reads = 0;
    const unavailable = async (): Promise<boolean> => {
        reads++;
        throw new Error("database unavailable");
    };
    assert.equal(
        await reconcileRecoveryFiles({
            env,
            signal: AbortSignal.timeout(5000),
            committed: unavailable,
        }),
        "none",
    );
    assert.equal(reads, 0);
    for (const committed of [false, true]) {
        const files = await prepareRecoveryFiles({
            ...config,
            id: randomUUID(),
            sources: [source, null],
            signal: AbortSignal.timeout(5000),
        });
        await files.install(AbortSignal.timeout(5000));
        await assert.rejects(
            reconcileRecoveryFiles({
                env: {
                    ...env,
                    DATABASE_URL:
                        "postgres://runtime@localhost/another_database",
                },
                signal: AbortSignal.timeout(5000),
                committed: async () => false,
            }),
            /configuration changed/,
        );
        await assert.rejects(
            reconcileRecoveryFiles({
                env,
                signal: AbortSignal.timeout(5000),
                committed: unavailable,
            }),
            /database unavailable/,
        );
        assert.equal(
            await readFile(join(config.roots[0].target, "image"), "utf8"),
            "restored",
        );
        assert.equal(
            await reconcileRecoveryFiles({
                env,
                signal: AbortSignal.timeout(5000),
                committed: async (id) => {
                    assert.equal(id, files.id);
                    return committed;
                },
            }),
            committed ? "completed" : "rolled_back",
        );
        if (!committed)
            await assert.rejects(
                readFile(join(config.roots[0].target, "image")),
                { code: "ENOENT" },
            );
    }
});

test("uninstalled recovery rolls back without requiring database availability", async (t) => {
    const base = await mkdtemp(join(tmpdir(), "stash-uninstalled-recovery-"));
    t.after(() => rm(base, { recursive: true, force: true }));
    const env = {
        STASH_DATA_DIR: join(base, "data"),
        DATABASE_URL: "postgres://runtime@localhost/stash_reconcile_test",
    };
    await prepareRecoveryFiles({
        ...recoveryFileConfiguration(env),
        id: randomUUID(),
        sources: [null, null],
        signal: AbortSignal.timeout(5000),
    });
    assert.equal(
        await reconcileRecoveryFiles({
            env,
            signal: AbortSignal.timeout(5000),
            committed: async () =>
                assert.fail("Uninstalled files cannot have committed"),
        }),
        "rolled_back",
    );
});
