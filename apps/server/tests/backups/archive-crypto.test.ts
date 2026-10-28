import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { type PathLike, watch } from "node:fs";
import fsPromises, {
    mkdtemp,
    readdir,
    readFile,
    rm,
    stat,
    writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
    decryptArchive,
    encryptArchive,
} from "../../src/services/backups/archive-crypto.js";

async function fixture(t: { after: (cleanup: () => Promise<void>) => void }) {
    const directory = await mkdtemp(join(tmpdir(), "stash-backup-crypto-"));
    t.after(() => rm(directory, { recursive: true, force: true }));

    return {
        input: join(directory, "input"),
        archive: join(directory, "archive"),
        output: join(directory, "output"),
        directory,
    };
}

test("encrypted archives round-trip binary content and use a new nonce each time", async (t) => {
    const f = await fixture(t);
    const bytes = randomBytes(2 * 1024 * 1024);
    const key = randomBytes(32);
    await writeFile(f.input, bytes);
    await encryptArchive(f.input, f.archive, key);
    await encryptArchive(f.input, f.output, key);
    assert.notDeepEqual(await readFile(f.archive), await readFile(f.output));
    await rm(f.output);
    await decryptArchive(f.archive, f.output, key);
    assert.deepEqual(await readFile(f.output), bytes);
    if (process.platform !== "win32")
        assert.equal((await stat(f.output)).mode & 0o777, 0o600);
});

test("an empty archive can be authenticated and decrypted", async (t) => {
    const f = await fixture(t);
    const key = randomBytes(32);
    await writeFile(f.input, "");
    await encryptArchive(f.input, f.archive, key);
    await decryptArchive(f.archive, f.output, key);
    assert.equal((await stat(f.output)).size, 0);
});

test("wrong keys and modified header, nonce, ciphertext or tag leave no plaintext output", async (t) => {
    const f = await fixture(t);
    const key = randomBytes(32);
    await writeFile(f.input, randomBytes(256));
    await encryptArchive(f.input, f.archive, key);
    await assert.rejects(
        decryptArchive(f.archive, f.output, randomBytes(32)),
        /could not be decrypted/,
    );
    await assert.rejects(stat(f.output), { code: "ENOENT" });
    const original = await readFile(f.archive);
    for (const position of [0, 8, 20, original.length - 1]) {
        const changed = Buffer.from(original);
        changed[position] ^= 1;
        await writeFile(f.archive, changed);
        await assert.rejects(
            decryptArchive(f.archive, f.output, key),
            /could not be decrypted/,
        );
        await assert.rejects(stat(f.output), { code: "ENOENT" });
    }
});

test("truncated archives fail without creating an output", async (t) => {
    const f = await fixture(t);
    for (const size of [0, 7, 19, 35]) {
        await writeFile(f.archive, Buffer.alloc(size));
        await assert.rejects(
            decryptArchive(f.archive, f.output, randomBytes(32)),
            /could not be decrypted/,
        );
        await assert.rejects(stat(f.output), { code: "ENOENT" });
    }
});

test("encryption and decryption never overwrite or delete an existing destination", async (t) => {
    const f = await fixture(t);
    const key = randomBytes(32);
    await writeFile(f.input, "content");
    await encryptArchive(f.input, f.archive, key);
    await writeFile(f.output, "keep-existing");
    await assert.rejects(encryptArchive(f.input, f.output, key));
    await assert.rejects(decryptArchive(f.archive, f.output, key));
    assert.equal(await readFile(f.output, "utf8"), "keep-existing");
});

test("cancelled and invalid-key operations do not leave partial output files", async (t) => {
    const f = await fixture(t);
    await writeFile(f.input, randomBytes(1024));
    const aborted = AbortSignal.abort(new Error("cancelled"));
    await assert.rejects(
        encryptArchive(f.input, f.archive, randomBytes(32), aborted),
    );
    await assert.rejects(
        encryptArchive(f.input, f.archive, randomBytes(31)),
        /32 bytes/,
    );
    assert.deepEqual(await readdir(f.directory), ["input"]);
    await encryptArchive(f.input, f.archive, randomBytes(32));
    await assert.rejects(
        decryptArchive(f.archive, f.output, randomBytes(32), aborted),
    );
    await assert.rejects(stat(f.output), { code: "ENOENT" });
});

test(
    "cancelling an operation after its output is created removes the partial archive",
    {
        timeout: 5000,
    },
    async (t) => {
        const f = await fixture(t);
        await writeFile(f.input, randomBytes(8 * 1024 * 1024));
        const controller = new AbortController();
        let observedOutput = false;
        const watcher = watch(f.directory, (_event, filename) => {
            if (filename?.toString() === "archive") {
                observedOutput = true;
                controller.abort();
            }
        });
        t.after(() => watcher.close());
        await assert.rejects(
            encryptArchive(
                f.input,
                f.archive,
                randomBytes(32),
                controller.signal,
            ),
        );
        assert.equal(observedOutput, true);
        await assert.rejects(stat(f.archive), { code: "ENOENT" });
    },
);

test("an unreadable source cannot leave an empty archive behind", async (t) => {
    const f = await fixture(t);
    await assert.rejects(encryptArchive(f.input, f.archive, randomBytes(32)));
    assert.deepEqual(await readdir(f.directory), []);
});

test(
    "cancelled decryption reports failure to remove plaintext staging",
    {
        timeout: 5000,
    },
    async (t) => {
        const f = await fixture(t);
        const key = randomBytes(32);
        await writeFile(f.input, randomBytes(8 * 1024 * 1024));
        await encryptArchive(f.input, f.archive, key);
        const controller = new AbortController();
        const originalUnlink = fsPromises.unlink;
        const cleanupFailure = Object.assign(new Error("cleanup denied"), {
            code: "EPERM",
        });
        t.mock.method(fsPromises, "unlink", async (path: PathLike) => {
            if (path === f.output) throw cleanupFailure;

            return originalUnlink(path);
        });
        syncBuiltinESMExports();
        t.after(() => {
            t.mock.restoreAll();
            syncBuiltinESMExports();
        });
        const watcher = watch(f.directory, (_event, filename) => {
            if (filename?.toString() === "output") controller.abort();
        });
        t.after(() => watcher.close());
        await assert.rejects(
            decryptArchive(f.archive, f.output, key, controller.signal),
            (error: unknown) =>
                error instanceof AggregateError &&
                error.errors.includes(cleanupFailure),
        );
        assert.equal((await stat(f.output)).isFile(), true);
    },
);
