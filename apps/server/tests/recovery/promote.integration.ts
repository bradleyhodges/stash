import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import {
    migrateDatabase,
    migrationManifest,
} from "@repo/database/scripts/migrations.mjs";
import pg from "pg";

import { createMaintenance } from "../../src/maintenance.js";
import { hasRecoveryCommit } from "../../src/services/recovery/commit.js";
import { promoteRecovery } from "../../src/services/recovery/promote.js";
import { reconcileRecoveryFiles } from "../../src/services/recovery/reconcile.js";
import {
    createRecoveryTarget,
    withRecoveryTarget,
} from "../../src/services/recovery/target.js";

/** Delay COMMIT in trusted fixture SQL so closing its client is demonstrably not proof of rollback. */
const fixture = async (
    t: { after(callback: () => Promise<void>): void },
    commitSeconds: 1 | 12,
) => {
    const configured =
        process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
    assert.ok(
        configured,
        "A PostgreSQL owner URL is required for disposable fixtures",
    );
    const directory = await mkdtemp(join(tmpdir(), "stash-promotion-commit-"));
    const database = `stash_promotion_test_${randomBytes(10).toString("hex")}`;
    const owner = new pg.Client({ connectionString: configured });
    await owner.connect();
    await owner.query(`CREATE DATABASE "${database}"`);
    const url = new URL(configured);
    url.pathname = `/${database}`;
    const live = new pg.Client({ connectionString: url.href });
    await live.connect();
    const env = {
        DATABASE_URL: url.href,
        MIGRATION_DATABASE_URL: url.href,
        STASH_DATA_DIR: join(directory, "data"),
        STASH_STORAGE_DIR: join(directory, "data", "storage"),
    };
    let target: Awaited<ReturnType<typeof createRecoveryTarget>> | undefined;
    t.after(async () => {
        try {
            await target?.dispose();
        } finally {
            await live.end();
            await owner.query(`DROP DATABASE "${database}" WITH (FORCE)`);
            await owner.end();
            await rm(directory, { recursive: true, force: true });
        }
    });
    await migrateDatabase(live);
    await live.query(
        `CREATE FUNCTION stash.fixture_commit_delay() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(${commitSeconds}); RETURN NEW; END $$`,
    );
    await live.query(
        "CREATE CONSTRAINT TRIGGER fixture_commit_delay AFTER INSERT ON stash.recovery_commit DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION stash.fixture_commit_delay()",
    );
    target = await createRecoveryTarget({
        workingDirectory: join(directory, "resources"),
        migrations: await migrationManifest(),
        env,
        signal: AbortSignal.timeout(30_000),
    });
    await withRecoveryTarget(
        {
            metadataPath: target.metadataPath,
            env,
            signal: AbortSignal.timeout(30_000),
        },
        async ({ client }) => {
            await client.query(
                `INSERT INTO stash."user"(id,email,username) VALUES('restored','fixture@example.invalid','restored')`,
            );
            await client.query(
                `INSERT INTO stash.user_role("user",role) VALUES('restored','admin')`,
            );
        },
    );
    await mkdir(env.STASH_STORAGE_DIR, { recursive: true });
    await writeFile(join(env.STASH_STORAGE_DIR, "image"), "original");
    const source = join(directory, "source");
    await mkdir(source);
    await writeFile(join(source, "image"), "restored");
    let resumes = 0;
    let releases = 0;
    const maintenance = createMaintenance({
        isReady: () => true,
        web: {
            supported: true,
            pause: async () => {},
            resume: async () => {
                resumes++;
            },
            close: () => {},
        },
        pauseJobs: async () => () => {
            releases++;
        },
        pauseLifecycle: async () => () => {},
        pauseProxy: async () => () => {},
        quiesceDatabase: async () => {},
    });
    t.after(() => maintenance.close());
    const cancel = new AbortController();
    let cancelTimer: ReturnType<typeof setTimeout> | undefined;
    t.after(async () => {
        clearTimeout(cancelTimer);
    });
    const id = randomUUID();
    return {
        live,
        id,
        env,
        maintenance,
        image: join(env.STASH_STORAGE_DIR, "image"),
        journal: join(env.STASH_DATA_DIR, "recovery", "files.json"),
        counts: () => ({ resumes, releases }),
        promote: () =>
            promoteRecovery({
                id,
                env,
                targetMetadataPath: target.metadataPath,
                sources: [source, null],
                signal: cancel.signal,
                snapshot: (operation, signal) =>
                    maintenance.snapshot(operation, signal),
                committing: async () => {
                    cancelTimer = setTimeout(() => cancel.abort(), 100);
                },
            }),
    };
};

test("uncertain COMMIT waits for the original transaction before keeping restored files despite cancellation", {
    timeout: 30_000,
}, async (t) => {
    const f = await fixture(t, 1);
    await f.promote();
    assert.equal(await hasRecoveryCommit(f.live, f.id), true);
    assert.equal(await readFile(f.image, "utf8"), "restored");
    assert.equal(f.maintenance.state.active, false);
    assert.deepEqual(f.counts(), { resumes: 1, releases: 1 });
    await assert.rejects(readFile(f.journal), { code: "ENOENT" });
});

test("a marker-fence timeout retains installed files and maintenance until startup can resolve the late commit", {
    timeout: 45_000,
}, async (t) => {
    const f = await fixture(t, 12);
    await assert.rejects(f.promote(), { code: "recovery_required" });
    assert.equal(f.maintenance.state.active, true);
    assert.equal(f.maintenance.state.phase, "failed");
    assert.deepEqual(f.counts(), { resumes: 0, releases: 0 });
    assert.equal(await readFile(f.image, "utf8"), "restored");
    assert.equal(
        JSON.parse(await readFile(f.journal, "utf8")).phase,
        "installed",
    );
    assert.equal(await hasRecoveryCommit(f.live, f.id), false);
    await delay(2500);
    assert.equal(await hasRecoveryCommit(f.live, f.id), true);
    assert.equal(
        await reconcileRecoveryFiles({
            env: f.env,
            signal: AbortSignal.timeout(5000),
        }),
        "completed",
    );
    assert.equal(await readFile(f.image, "utf8"), "restored");
    await assert.rejects(readFile(f.journal), { code: "ENOENT" });
});
