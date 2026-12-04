import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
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
import { buffer, text } from "node:stream/consumers";
import { test } from "node:test";
import { MAX_RECOVERY_UPLOAD_BYTES } from "@repo/setup/recovery";

import { createArchive } from "../../src/services/backups/archive.js";
import { encryptArchive } from "../../src/services/backups/archive-crypto.js";
import { PRIVATE_JSON_LIMIT } from "../../src/services/backups/private-files.js";
import {
    prepareRecovery,
    RecoveryArchiveKeyError,
} from "../../src/services/recovery/prepare.js";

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
        encrypted = join(root, "backup.stashbackup"),
        legacy = join(root, "legacy.stashbackup");
    await encryptArchive(archive, encrypted, recoveryKey);
    const nonce = randomBytes(12);
    const header = Buffer.concat([Buffer.from("STASHBK1"), nonce]);
    const cipher = createCipheriv("aes-256-gcm", recoveryKey, nonce);
    cipher.setAAD(header);
    await writeFile(
        legacy,
        Buffer.concat([
            header,
            cipher.update(await readFile(archive)),
            cipher.final(),
            cipher.getAuthTag(),
        ]),
    );
    const workDirectory = join(root, "recovery");

    return {
        root,
        archive,
        encrypted,
        legacy,
        recoveryKey,
        workDirectory,
        manifest,
    };
}

test("independent uploaded and remote recovery archives preserve originals and validate before returning private staging", async (t) => {
    const f = await fixture(t);
    for (const source of [f.archive, f.encrypted, f.legacy]) {
        const before = await readFile(source);
        const checksum =
            source === f.legacy
                ? {
                      sha256: createHash("sha256").update(before).digest("hex"),
                      encryption: "aes-256-gcm" as const,
                  }
                : {
                      sha512: createHash("sha512").update(before).digest("hex"),
                      encryption:
                          source === f.archive
                              ? ("none" as const)
                              : ("ml-kem-1024-chacha20-poly1305" as const),
                  };
        let validated = false;
        const result = await prepareRecovery({
            source,
            workDirectory: f.workDirectory,
            key: f.recoveryKey.toString("hex"),
            signal: new AbortController().signal,
            expected: { size: before.length, ...checksum },
            validateDump: async (input, directory) => {
                assert.equal(await text(input.stream()), "PGDMP-fixture");
                assert.deepEqual(await readdir(directory), []);
                validated = true;
            },
        });
        assert.equal(validated, true);
        assert.deepEqual(result.manifest, f.manifest);
        assert.deepEqual(await readFile(source), before);
        const replacement = Buffer.from(
            "caller replaced the source after verification",
        );
        for (let replay = 0; replay < 2; replay++) {
            if (replay === 1) await writeFile(source, replacement);

            const entries: string[] = [];
            await result.replayFiles(async (entry) => {
                entries.push(`${entry.root}/${entry.path}`);
                assert.deepEqual(
                    await buffer(entry.stream),
                    Buffer.from([0, 1, 255, 100]),
                );
            }, new AbortController().signal);
            assert.deepEqual(entries, ["storage/photo.webp"]);
        }
        assert.equal(result.instanceSecrets.encryptionKey, "a".repeat(64));
        assert.equal(await text(result.databaseDump.stream()), "PGDMP-fixture");
        assert.deepEqual(await readFile(source), replacement);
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

test("an invalid authentication tag fails before recovery parses the payload", async (t) => {
    const f = await fixture(t);
    const malformed = join(f.root, "malformed");
    const encrypted = join(f.root, "malformed.stashbackup");
    await writeFile(malformed, Buffer.alloc(512 * 1024));
    await encryptArchive(malformed, encrypted, f.recoveryKey);
    const tampered = await readFile(encrypted);
    tampered[tampered.length - 1] ^= 1;
    await writeFile(encrypted, tampered);

    await assert.rejects(
        prepareRecovery({
            source: encrypted,
            workDirectory: f.workDirectory,
            key: f.recoveryKey.toString("hex"),
            signal: new AbortController().signal,
            validateDump: async () => assert.fail("Unexpected dump validation"),
        }),
        RecoveryArchiveKeyError,
    );
    assert.deepEqual(await readdir(f.workDirectory), []);
});

test("oversized and malformed instance metadata fail without retaining the dump or exposing input", async (t) => {
    const f = await fixture(t);
    const cases = [
        [
            Buffer.alloc(PRIVATE_JSON_LIMIT + 1, 32),
            "Backup metadata limit exceeded",
        ],
        [Buffer.from("metadata-fixture-secret"), "Invalid backup metadata"],
        [
            Buffer.from('{"metadata-fixture-secret":true}'),
            "Invalid backup metadata",
        ],
    ] as const;
    for (const [index, [instanceMetadata, message]] of cases.entries()) {
        const invalid = join(f.root, `invalid-${index}.tar.gz`);
        await createArchive({
            destination: invalid,
            databaseDump: join(f.root, "database.dump"),
            instanceMetadata,
            manifest: f.manifest,
            directories: [],
        });

        await assert.rejects(
            prepareRecovery({
                source: invalid,
                workDirectory: f.workDirectory,
                signal: new AbortController().signal,
                validateDump: async () =>
                    assert.fail("Unexpected dump validation"),
            }),
            (error: unknown) => {
                assert.ok(error instanceof Error);
                assert.equal(error.message, message);
                assert.equal(error.cause, undefined);
                return true;
            },
        );
        assert.deepEqual(await readdir(f.workDirectory), []);
    }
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
