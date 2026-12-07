import assert from "node:assert/strict";
import {
    createCipheriv,
    createDecipheriv,
    createHash,
    hkdfSync,
    randomBytes,
    webcrypto,
} from "node:crypto";
import { watch } from "node:fs";
import {
    mkdtemp,
    open,
    readdir,
    readFile,
    rm,
    stat,
    utimes,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { ml_kem1024 } from "@noble/post-quantum/ml-kem.js";
import {
    encryptArchive,
    openAuthenticatedArchive,
} from "../../src/services/backups/archive-crypto.js";
import acvp from "./ml-kem-1024-acvp.json" with { type: "json" };

interface ArchiveCryptoFixture {
    input: string;
    archive: string;
    output: string;
    directory: string;
}

/** Give each test isolated paths for sources and encrypted output. */
const fixture = async (t: TestContext): Promise<ArchiveCryptoFixture> => {
    const directory = await mkdtemp(join(tmpdir(), "stash-backup-crypto-"));
    t.after(() => rm(directory, { recursive: true, force: true }));

    return {
        input: join(directory, "input"),
        archive: join(directory, "archive"),
        output: join(directory, "output"),
        directory,
    };
};

/**
 * Collect an authenticated plaintext stream for assertions.
 *
 * @param path - The encrypted fixture archive.
 * @param key - The fixture's recovery key.
 * @param signal - Optional cancellation for authentication and replay.
 *
 * @returns The fully replayed plaintext bytes.
 */
const readArchive = async (
    path: string,
    key: Buffer,
    signal?: AbortSignal,
): Promise<Buffer> => {
    const file = await open(path, "r");
    try {
        const replay = await openAuthenticatedArchive(file, key, signal);
        const chunks: Buffer[] = [];
        for await (const chunk of replay()) chunks.push(chunk);

        return Buffer.concat(chunks);
    } finally {
        await file.close();
    }
};

test("encrypted archives round-trip binary content and use a new nonce each time", async (t) => {
    const f = await fixture(t);
    const bytes = randomBytes(2 * 1024 * 1024);
    const key = randomBytes(32);
    await writeFile(f.input, bytes);
    await encryptArchive(f.input, f.archive, key);
    await encryptArchive(f.input, f.output, key);
    const first = await readFile(f.archive);
    const second = await readFile(f.output);
    assert.equal(first.subarray(0, 8).toString("ascii"), "STASHBK2");
    assert.equal(first.length, 8 + 1568 + 12 + bytes.length + 16);
    assert.notDeepEqual(first.subarray(8, 1576), second.subarray(8, 1576));
    assert.deepEqual(await readArchive(f.archive, key), bytes);
    if (process.platform !== "win32")
        assert.equal((await stat(f.archive)).mode & 0o777, 0o600);
});

test("existing STASHBK1 AES archives remain recoverable with the original recovery key", async (t) => {
    const f = await fixture(t);
    const key = randomBytes(32);
    const nonce = Buffer.alloc(12, 7);
    const plaintext = Buffer.from("Legacy backup content");
    const header = Buffer.concat([Buffer.from("STASHBK1"), nonce]);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(header);
    await writeFile(
        f.archive,
        Buffer.concat([
            header,
            cipher.update(plaintext),
            cipher.final(),
            cipher.getAuthTag(),
        ]),
    );

    assert.deepEqual(await readArchive(f.archive, key), plaintext);
});

/** Compare the complete ACVP byte strings while keeping the fixture compact. */
const sha512 = (bytes: Uint8Array): string =>
    createHash("sha512").update(bytes).digest("hex");

// NIST ACVP-Server v1.1.0.43, ML-KEM-keyGen-FIPS203 group 3, case 51.
test("ML-KEM-1024 derives the NIST ACVP sample key pair", () => {
    const { seed, encapsulationKeySha512, decapsulationKeySha512 } =
        acvp.keyGeneration;
    const { publicKey, secretKey } = ml_kem1024.keygen(
        Buffer.from(seed, "hex"),
    );

    assert.equal(sha512(publicKey), encapsulationKeySha512);
    assert.equal(sha512(secretKey), decapsulationKeySha512);
});

// NIST ACVP-Server v1.1.0.43, ML-KEM-encapDecap-FIPS203 group 3, case 51.
test("ML-KEM-1024 produces the NIST ACVP sample encapsulation", () => {
    const { publicKey, randomness, ciphertextSha512, sharedSecret } =
        acvp.encapsulation;
    const output = ml_kem1024.encapsulate(
        Buffer.from(publicKey, "base64"),
        Buffer.from(randomness, "hex"),
    );

    assert.equal(sha512(output.cipherText), ciphertextSha512);
    assert.equal(
        Buffer.from(output.sharedSecret).toString("hex"),
        sharedSecret,
    );
});

test("the v2 archive interoperates with Node's native ML-KEM-1024 implementation", async (t) => {
    const { subtle } = webcrypto;
    if (typeof subtle.decapsulateBits !== "function") {
        t.skip("Native ML-KEM is unavailable on this Node version");
        return;
    }
    const f = await fixture(t);
    const recovery = Buffer.alloc(32, 42);
    const plaintext = Buffer.from("Portable archive");
    await writeFile(f.input, plaintext);
    await encryptArchive(f.input, f.archive, recovery);

    const bytes = await readFile(f.archive);
    const header = bytes.subarray(0, 1588);
    const seed = hkdfSync(
        "sha512",
        recovery,
        "",
        "stash:backup:v2:ml-kem-1024:recipient",
        64,
    );
    const nativeKey = await subtle.importKey(
        "raw-seed",
        seed,
        "ML-KEM-1024",
        false,
        ["decapsulateBits"],
    );
    const shared = await subtle.decapsulateBits(
        "ML-KEM-1024",
        nativeKey,
        header.subarray(8, 1576),
    );
    const key = Buffer.from(
        hkdfSync(
            "sha512",
            shared,
            "",
            "stash:backup:v2:chacha20-poly1305:payload",
            32,
        ),
    );
    const cipher = createDecipheriv(
        "chacha20-poly1305",
        key,
        header.subarray(1576),
        { authTagLength: 16 },
    );
    cipher.setAAD(header);
    cipher.setAuthTag(bytes.subarray(-16));
    assert.deepEqual(
        Buffer.concat([
            cipher.update(bytes.subarray(1588, -16)),
            cipher.final(),
        ]),
        plaintext,
    );
});

test("an empty archive can be authenticated and decrypted", async (t) => {
    const f = await fixture(t);
    const key = randomBytes(32);
    await writeFile(f.input, "");
    await encryptArchive(f.input, f.archive, key);
    assert.equal((await readArchive(f.archive, key)).length, 0);
});

test("wrong keys and modified header, nonce, ciphertext or tag reject before returning a reader", async (t) => {
    const f = await fixture(t);
    const key = randomBytes(32);
    await writeFile(f.input, randomBytes(256));
    await encryptArchive(f.input, f.archive, key);
    await assert.rejects(readArchive(f.archive, randomBytes(32)));
    const original = await readFile(f.archive);
    for (const position of [0, 8, 1576, 1588, original.length - 1]) {
        const changed = Buffer.from(original);
        changed[position] ^= 1;
        await writeFile(f.archive, changed);
        await assert.rejects(readArchive(f.archive, key));
    }
});

test("rejects a truncated authenticated archive before handing off a reader", async (t) => {
    const f = await fixture(t);
    const key = Buffer.alloc(32, 42);
    await writeFile(f.input, "A restore depends on this payload");
    await encryptArchive(f.input, f.archive, key);

    // Preserve the format and header while simulating a download cut short during the tag
    const complete = await readFile(f.archive);
    await writeFile(f.archive, complete.subarray(0, -1));

    const file = await open(f.archive, "r");
    try {
        await assert.rejects(
            openAuthenticatedArchive(file, key),
            /authenticate/i,
        );
    } finally {
        await file.close();
    }
});

test("encryption never overwrites or deletes an existing destination", async (t) => {
    const f = await fixture(t);
    const key = randomBytes(32);
    await writeFile(f.input, "content");
    await encryptArchive(f.input, f.archive, key);
    await writeFile(f.output, "keep-existing");
    await assert.rejects(encryptArchive(f.input, f.output, key));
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
    await assert.rejects(readArchive(f.archive, randomBytes(32), aborted));
});

test("cancelling an operation after its output is created removes the partial archive", {
    timeout: 5000,
}, async (t) => {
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
        encryptArchive(f.input, f.archive, randomBytes(32), controller.signal),
    );
    assert.equal(observedOutput, true);
    await assert.rejects(stat(f.archive), { code: "ENOENT" });
});

test("an unreadable source cannot leave an empty archive behind", async (t) => {
    const f = await fixture(t);
    await assert.rejects(encryptArchive(f.input, f.archive, randomBytes(32)));
    assert.deepEqual(await readdir(f.directory), []);
});

test("a change between authentication and replay rejects before yielding plaintext", async (t) => {
    const f = await fixture(t);
    const key = randomBytes(32);
    await writeFile(f.input, randomBytes(1024));
    await encryptArchive(f.input, f.archive, key);

    const file = await open(f.archive, "r");
    try {
        const replay = await openAuthenticatedArchive(file, key);
        const metadata = await file.stat();
        const modified = await readFile(f.archive);
        modified[modified.length - 17] ^= 1;
        await writeFile(f.archive, modified);
        await utimes(
            f.archive,
            metadata.atime,
            new Date(metadata.mtimeMs + 1000),
        );
        assert.equal((await file.stat()).size, metadata.size);
        await assert.rejects(async () => {
            for await (const _chunk of replay())
                assert.fail("Unexpected plaintext");
        }, /Recovery archive changed/);
    } finally {
        await file.close();
    }
});
