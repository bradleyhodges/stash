import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    rename,
    rm,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

import { withBackupLock } from "../../src/services/backups/private-files.js";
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
    for (const [version, committed] of [
        [1, false],
        [2, false],
        [1, true],
        [2, true],
    ] as const) {
        const files = await prepareRecoveryFiles({
            ...config,
            id: randomUUID(),
            sources: [source, null],
            signal: AbortSignal.timeout(5000),
        });
        await files.install(AbortSignal.timeout(5000));
        const path = join(config.journalDirectory, "files.json");
        const journal = JSON.parse(await readFile(path, "utf8"));
        const boundDatabase = "localhost:5432/stash_reconcile_test";
        assert.equal(journal.version, 2);
        assert.equal(
            journal.binding,
            createHash("sha512").update(boundDatabase).digest("hex"),
        );
        for (const root of config.roots) {
            const entries = join(
                root.target,
                `.stash-restore-${files.id}`,
                "entries",
            );
            for (const filename of await readdir(entries)) {
                const entry = JSON.parse(
                    await readFile(join(entries, filename), "utf8"),
                );
                assert.equal(
                    filename,
                    `${createHash("sha512").update(entry.name).digest("hex")}.json`,
                );
                if (version === 1)
                    await rename(
                        join(entries, filename),
                        join(
                            entries,
                            `${createHash("sha256").update(entry.name).digest("hex")}.json`,
                        ),
                    );
            }
        }
        if (version === 1)
            await writeFile(
                path,
                JSON.stringify({
                    ...journal,
                    version,
                    binding: createHash("sha256")
                        .update(boundDatabase)
                        .digest("hex"),
                }),
            );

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

test("another process cannot reconcile while an active restore owns the recovery lock", async (t) => {
    const base = await mkdtemp(join(tmpdir(), "stash-reconcile-lock-"));
    t.after(() => rm(base, { recursive: true, force: true }));
    const env = {
        STASH_DATA_DIR: join(base, "data"),
        DATABASE_URL: "postgres://runtime@localhost/stash_reconcile_test",
    };
    const config = recoveryFileConfiguration(env);
    const source = join(base, "source");
    await mkdir(source);
    await mkdir(config.roots[0].target, { recursive: true });
    await writeFile(join(source, "image"), "restored");
    await writeFile(join(config.roots[0].target, "image"), "original");

    /** A separate process must hit the real filesystem lock before reading or resolving a journal. */
    const contend = async (): Promise<void> => {
        const { stdout } = await promisify(execFile)(
            process.execPath,
            [
                "--conditions=react-server",
                "--import",
                "tsx",
                "--input-type=module",
                "-e",
                `import { reconcileRecoveryFiles } from './src/services/recovery/reconcile.ts';
             try {
                 await reconcileRecoveryFiles({
                     env: { STASH_DATA_DIR: process.env.RECOVERY_TEST_DIRECTORY, DATABASE_URL: 'postgres://runtime@localhost/stash_reconcile_test' },
                     signal: AbortSignal.timeout(5000),
                     committed: async () => { throw new Error('Marker must not be queried while restore is active'); }
                 });
                 console.log('incorrectly-reconciled');
             } catch (error) {
                 if (error?.code !== 'ELOCKED') throw error;
                 console.log('busy');
             }`,
            ],
            {
                cwd: new URL("../../", import.meta.url),
                env: {
                    ...process.env,
                    RECOVERY_TEST_DIRECTORY: env.STASH_DATA_DIR,
                },
                windowsHide: true,
                timeout: 10_000,
            },
        );
        assert.equal(stdout.trim(), "busy");
    };
    await withBackupLock(
        config.journalDirectory,
        AbortSignal.timeout(20_000),
        async (signal) => {
            // Even before files.json exists, a different process must not start application writers.
            await contend();
            const files = await prepareRecoveryFiles({
                ...config,
                id: randomUUID(),
                sources: [source, null],
                signal,
            });
            await files.install(signal);
            const journal = join(config.journalDirectory, "files.json");
            const before = await readFile(journal, "utf8");
            await contend();
            assert.equal(await readFile(journal, "utf8"), before);
            assert.equal(
                await readFile(join(config.roots[0].target, "image"), "utf8"),
                "restored",
            );
        },
    );
    assert.equal(
        await reconcileRecoveryFiles({
            env,
            signal: AbortSignal.timeout(5000),
            committed: async () => false,
        }),
        "rolled_back",
    );
    assert.equal(
        await readFile(join(config.roots[0].target, "image"), "utf8"),
        "original",
    );
});

test("ordinary startup without a journal does not require recovery database configuration", async (t) => {
    const base = await mkdtemp(join(tmpdir(), "stash-reconcile-empty-"));
    t.after(() => rm(base, { recursive: true, force: true }));
    assert.equal(
        await reconcileRecoveryFiles({
            env: { STASH_DATA_DIR: base },
            signal: AbortSignal.timeout(5000),
        }),
        "none",
    );
});
