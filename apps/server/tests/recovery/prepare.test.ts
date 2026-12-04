import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import {
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    rm,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, parse } from "node:path";
import { test } from "node:test";
import { MAX_RECOVERY_UPLOAD_BYTES } from "@repo/setup/recovery";

import { createArchive } from "../../src/services/backups/archive.js";
import { encryptArchive } from "../../src/services/backups/archive-crypto.js";
import { prepareRecovery } from "../../src/services/recovery/prepare.js";

async function fixture(t: { after(fn: () => Promise<void>): void }) {
    const root = await mkdtemp(join(tmpdir(), "stash-recovery-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const storage = join(root, "storage");
    await mkdir(storage);
    await writeFile(join(storage, "photo.webp"), Buffer.from([0, 1, 255, 100]));
    const databaseDump = join(root, "database.dump"),
        instanceMetadata = join(root, "instance.json"),
        archive = join(root, "backup.gz");
    await writeFile(databaseDump, "PGDMP-fixture");
    await writeFile(
        instanceMetadata,
        JSON.stringify({ version: 1, encryptionKey: "a".repeat(64) }),
    );
    const manifest = {
        format: 1 as const,
        createdAt: "2026-10-28T00:00:00.000Z",
        appVersion: "1.0.0",
        sourceCommit: "abcdef123",
        postgresVersion: "18.6",
    };
    await createArchive({
        destination: archive,
        databaseDump,
        instanceMetadata,
        manifest,
        directories: [{ path: storage, prefix: "storage" }],
    });
    const recoveryKey = randomBytes(32),
        encrypted = join(root, "backup.stashbackup");
    await encryptArchive(archive, encrypted, recoveryKey);
    const workDirectory = join(root, "recovery");

    return { root, archive, encrypted, recoveryKey, workDirectory, manifest };
}

test("independent uploaded and remote recovery archives preserve originals and validate before returning private staging", async (t) => {
    const f = await fixture(t);
    for (const source of [f.archive, f.encrypted]) {
        const before = await readFile(source);
        let validated = false;
        const result = await prepareRecovery({
            source,
            workDirectory: f.workDirectory,
            key: f.recoveryKey.toString("hex"),
            signal: new AbortController().signal,
            expected: {
                size: before.length,
                sha512: createHash("sha512").update(before).digest("hex"),
                encryption:
                    source === f.archive
                        ? "none"
                        : "ml-kem-1024-chacha20-poly1305",
            },
            validateDump: async (input) => {
                assert.equal(await readFile(input, "utf8"), "PGDMP-fixture");
                validated = true;
            },
        });
        assert.equal(validated, true);
        assert.deepEqual(result.manifest, f.manifest);
        assert.deepEqual(
            await readFile(join(result.directory, "storage/photo.webp")),
            Buffer.from([0, 1, 255, 100]),
        );
        assert.equal(
            JSON.parse(
                await readFile(join(result.directory, "instance.json"), "utf8"),
            ).encryptionKey,
            "a".repeat(64),
        );
        assert.deepEqual(await readFile(source), before);
        await result.dispose();
        await result.dispose();
        assert.deepEqual(await readdir(f.workDirectory), []);
    }
});

test("bad keys, metadata, size limits and native validation failures leave no recovery staging", async (t) => {
    const f = await fixture(t);
    const base = {
        source: f.encrypted,
        workDirectory: f.workDirectory,
        signal: new AbortController().signal,
        validateDump: async () => {
            throw new Error("must not validate untrusted contents");
        },
    };
    for (const changes of [
        {},
        { key: "0".repeat(64) },
        { maxArchiveBytes: 3 },
        {
            key: f.recoveryKey.toString("hex"),
            expected: {
                size: 42,
                sha256: "0".repeat(64),
                encryption: "aes-256-gcm" as const,
            },
        },
        { source: f.archive, maxExpandedBytes: 1 },
        {
            source: f.archive,
            validateDump: async () => {
                throw new Error("Invalid native dump");
            },
        },
    ]) {
        await assert.rejects(prepareRecovery({ ...base, ...changes }));
        assert.deepEqual(await readdir(f.workDirectory), []);
    }
    for (const root of [parse(f.root).root, `${parse(f.root).root}folder/..`])
        await assert.rejects(
            prepareRecovery({ ...base, workDirectory: root }),
            /workspace/,
        );
    await assert.rejects(
        prepareRecovery({
            ...base,
            maxArchiveBytes: MAX_RECOVERY_UPLOAD_BYTES + 1,
        }),
        /limits/,
    );
});

test("late cancellation after dump validation removes sensitive staging and preserves caller input", async (t) => {
    const f = await fixture(t),
        controller = new AbortController();
    const before = await readFile(f.archive);
    await assert.rejects(
        prepareRecovery({
            source: f.archive,
            workDirectory: f.workDirectory,
            signal: controller.signal,
            validateDump: async () => {
                controller.abort();
            },
        }),
    );
    assert.deepEqual(await readdir(f.workDirectory), []);
    assert.deepEqual(await readFile(f.archive), before);
});
