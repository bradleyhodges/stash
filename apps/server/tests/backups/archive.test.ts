import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs, { createWriteStream } from "node:fs";
import fsPromises, {
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    rm,
    stat,
    symlink,
    writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { type TestContext, test } from "node:test";
import { createGzip } from "node:zlib";
import { type Header, pack } from "tar-stream";
import {
    type BackupManifest,
    createArchive,
    extractArchive,
} from "../../src/services/backups/archive.js";
import { stageDatabaseDump } from "../../src/services/backups/staged-dump.js";

type HeaderInput = Partial<Header> & Pick<Header, "name">;

const manifest: BackupManifest = {
    format: 1,
    createdAt: "2026-10-28T10:00:00.000Z",
    appVersion: "1.0.0",
    sourceCommit: "0123456789abcdef",
    postgresVersion: "18.0",
};

interface ArchiveFixture {
    directory: string;
    storage: string;
    databaseDump: string;
    destination: string;
    stagingDirectory: string;
}

/** Create an isolated capture root with a synthetic native dump. */
const fixture = async (t: TestContext): Promise<ArchiveFixture> => {
    const directory = await mkdtemp(join(tmpdir(), "stash-archive-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const storage = join(directory, "storage");
    await mkdir(storage);
    const databaseDump = join(directory, "database.dump");
    await writeFile(databaseDump, "PGDMP-test-fixture");

    return {
        directory,
        storage,
        databaseDump,
        destination: join(directory, "backup.tar.gz"),
        stagingDirectory: join(directory, "restore"),
    };
};

test("a changed sealed database dump cannot finish an archive", async (t) => {
    const f = await fixture(t);
    const signal = new AbortController().signal;
    const ciphertext = join(f.directory, "sealed-dump");
    const databaseDump = await stageDatabaseDump(
        ciphertext,
        true,
        (output) => pipeline(Readable.from(["PGDMP-fixture"]), output),
        signal,
    );
    const changed = await readFile(ciphertext);
    changed[0] = (changed[0] ?? 0) ^ 0xff;
    await writeFile(ciphertext, changed);

    await assert.rejects(
        createArchive({
            destination: f.destination,
            directories: [],
            databaseDump,
            manifest,
            recoveryKey: randomBytes(32),
            signal,
        }),
        /authenticate data/i,
    );
    await assert.rejects(stat(f.destination), { code: "ENOENT" });
});

test("database capture rejects a dump as soon as it exceeds the archive entry limit", async (t) => {
    const f = await fixture(t);
    const signal = new AbortController().signal;

    for (const encrypted of [false, true]) {
        const path = join(f.directory, encrypted ? "sealed" : "plaintext");
        const exactPath = `${path}-at-limit`;
        await stageDatabaseDump(
            exactPath,
            encrypted,
            (output) => pipeline(Readable.from([Buffer.alloc(8)]), output),
            signal,
            8,
        );
        assert.equal((await stat(exactPath)).size, 8);

        await assert.rejects(
            stageDatabaseDump(
                path,
                encrypted,
                (output) =>
                    pipeline(
                        Readable.from([Buffer.alloc(8), Buffer.alloc(1)]),
                        output,
                    ),
                signal,
                8,
            ),
            /database dump exceeds the supported backup entry limit/i,
        );
    }
});

test("extraction preserves free-space reserve and leaves no staging directory", async (t) => {
    const f = await fixture(t);
    await createArchive({ ...f, directories: [], manifest });
    const disk = await fsPromises.statfs(f.directory, { bigint: true });
    t.mock.method(fsPromises, "statfs", async () => ({ ...disk, bavail: 0n }));
    syncBuiltinESMExports();
    try {
        await assert.rejects(
            extractArchive({
                source: f.destination,
                stagingDirectory: f.stagingDirectory,
            }),
            /Insufficient backup extraction space/,
        );
        await assert.rejects(stat(f.stagingDirectory), { code: "ENOENT" });
    } finally {
        t.mock.restoreAll();
        syncBuiltinESMExports();
    }
});

/**
 * Write a tar fixture without the production writer's validation.
 *
 * @param destination - The compressed archive path under a temporary test root.
 * @param entries - The headers and optional bodies to feed to the reader.
 */
const crafted = async (
    destination: string,
    entries: { header: HeaderInput; body?: Buffer }[],
): Promise<void> => {
    const archive = pack();
    const pumping = pipeline(
        archive,
        createGzip(),
        createWriteStream(destination),
    );

    // Insert each supplied entry in order to preserve intentionally invalid fixtures
    for (const { header, body = Buffer.alloc(0) } of entries) {
        await new Promise<void>((resolve, reject) =>
            archive.entry(header, body, (error) =>
                error ? reject(error) : resolve(),
            ),
        );
    }

    archive.finalize();
    await pumping;
};

/** Supply the two mandatory entries before a test adds its case-specific data. */
const standardEntries = (): { header: HeaderInput; body: Buffer }[] => [
    {
        header: { name: "manifest.json" },
        body: Buffer.from(JSON.stringify(manifest)),
    },
    { header: { name: "database.dump" }, body: Buffer.from("PGDMP-test") },
];

test("compressed archives round-trip database, storage and application data", async (t) => {
    const f = await fixture(t);
    const image = randomBytes(128 * 1024);
    await mkdir(join(f.storage, "property-covers"));
    await writeFile(join(f.storage, "property-covers", "home.webp"), image);
    const application = join(f.directory, "application");
    await mkdir(application);
    await writeFile(join(application, "identity.json"), '{"id":"persistent"}');
    await createArchive({
        ...f,
        manifest,
        directories: [
            { path: f.storage, prefix: "storage" },
            { path: application, prefix: "application" },
        ],
    });
    const result = await extractArchive({
        source: f.destination,
        stagingDirectory: f.stagingDirectory,
    });
    assert.deepEqual(result.manifest, manifest);
    assert.equal(result.files, 4);
    assert.deepEqual(
        await readFile(
            join(f.stagingDirectory, "storage/property-covers/home.webp"),
        ),
        image,
    );
    assert.equal(
        await readFile(join(f.stagingDirectory, "database.dump"), "utf8"),
        "PGDMP-test-fixture",
    );
    assert.equal(
        await readFile(
            join(f.stagingDirectory, "application/identity.json"),
            "utf8",
        ),
        '{"id":"persistent"}',
    );
    if (process.platform !== "win32") {
        assert.equal((await stat(f.destination)).mode & 0o777, 0o600);
        assert.equal((await stat(f.stagingDirectory)).mode & 0o777, 0o700);
    }
});

test("cancelling an encrypted archive while its first tar entry is active removes partial output", async (t) => {
    const f = await fixture(t);
    const controller = new AbortController();
    const original = fs.createWriteStream;
    t.mock.method(
        fs,
        "createWriteStream",
        (...args: Parameters<typeof original>) => {
            queueMicrotask(() => controller.abort());

            return original(...args);
        },
    );
    syncBuiltinESMExports();
    t.after(() => {
        t.mock.restoreAll();
        syncBuiltinESMExports();
    });

    await assert.rejects(
        createArchive({
            ...f,
            manifest,
            directories: [],
            recoveryKey: randomBytes(32),
            signal: controller.signal,
        }),
        { name: "AbortError" },
    );
    await assert.rejects(stat(f.destination), { code: "ENOENT" });
});

test("extract rejects traversal, absolute, alternate-stream and nonportable paths", async (t) => {
    const f = await fixture(t);
    for (const name of [
        "../escape",
        "/absolute",
        "storage/../../escape",
        "storage\\escape",
        "storage/file:stream",
        "storage/CON",
        "storage/trailing.",
        "storage/./file",
        "storage//file",
    ]) {
        await crafted(f.destination, [
            ...standardEntries(),
            { header: { name }, body: Buffer.from("bad") },
        ]);
        await assert.rejects(
            extractArchive({
                source: f.destination,
                stagingDirectory: f.stagingDirectory,
            }),
            /path/,
        );
        await assert.rejects(stat(f.stagingDirectory), { code: "ENOENT" });
    }
    await assert.rejects(stat(join(f.directory, "escape")), { code: "ENOENT" });
});

test("extract rejects links, special entries, duplicates and unknown roots", async (t) => {
    const f = await fixture(t);
    for (const header of [
        { name: "storage/link", type: "symlink", linkname: "../../escape" },
        { name: "storage/link", type: "link", linkname: "database.dump" },
        { name: "storage/device", type: "character-device" },
        { name: "secrets/file" },
        { name: "database.dump" },
    ] as HeaderInput[]) {
        await crafted(f.destination, [...standardEntries(), { header }]);
        await assert.rejects(
            extractArchive({
                source: f.destination,
                stagingDirectory: f.stagingDirectory,
            }),
        );
        await assert.rejects(stat(f.stagingDirectory), { code: "ENOENT" });
    }
    await crafted(f.destination, [
        ...standardEntries(),
        { header: { name: "storage/a" } },
        { header: { name: "storage/A" } },
    ]);
    await assert.rejects(
        extractArchive({
            source: f.destination,
            stagingDirectory: f.stagingDirectory,
        }),
        /Duplicate/,
    );
});

test("extract validates manifest before writing data and requires a database dump", async (t) => {
    const f = await fixture(t);
    for (const entries of [
        standardEntries().slice(0, 1),
        standardEntries().reverse(),
        [
            {
                header: { name: "manifest.json" },
                body: Buffer.from('{"format":999}'),
            },
            standardEntries()[1],
        ],
    ]) {
        await crafted(f.destination, entries);
        await assert.rejects(
            extractArchive({
                source: f.destination,
                stagingDirectory: f.stagingDirectory,
            }),
        );
        await assert.rejects(stat(f.stagingDirectory), { code: "ENOENT" });
    }
});

test("extraction bounds file sizes, total decompression and number of entries", async (t) => {
    const f = await fixture(t);
    await crafted(f.destination, [
        ...standardEntries(),
        { header: { name: "storage/large" }, body: Buffer.alloc(64 * 1024) },
    ]);
    for (const limits of [
        { maxFileBytes: 1024 },
        { maxTotalBytes: 1024 },
        { maxFiles: 2 },
    ]) {
        await assert.rejects(
            extractArchive({
                source: f.destination,
                stagingDirectory: f.stagingDirectory,
                limits,
            }),
            /limit/,
        );
        await assert.rejects(stat(f.stagingDirectory), { code: "ENOENT" });
    }
});

test("corrupted or truncated compressed archives cannot leave a staging directory", async (t) => {
    const f = await fixture(t);
    await crafted(f.destination, standardEntries());
    const good = await readFile(f.destination);
    for (const bytes of [good.subarray(0, -5), Buffer.from("invalid")]) {
        await writeFile(f.destination, bytes);
        await assert.rejects(
            extractArchive({
                source: f.destination,
                stagingDirectory: f.stagingDirectory,
            }),
        );
        await assert.rejects(stat(f.stagingDirectory), { code: "ENOENT" });
    }
});

test("archive creation and extraction preserve existing destinations", async (t) => {
    const f = await fixture(t);
    await writeFile(f.destination, "keep");
    await assert.rejects(createArchive({ ...f, manifest, directories: [] }));
    assert.equal(await readFile(f.destination, "utf8"), "keep");
    await mkdir(f.stagingDirectory);
    await writeFile(join(f.stagingDirectory, "keep"), "keep");
    await assert.rejects(
        extractArchive({
            source: f.destination,
            stagingDirectory: f.stagingDirectory,
        }),
    );
    assert.deepEqual(await readdir(f.stagingDirectory), ["keep"]);
});

test("creation fails closed for links and leaves no incomplete archive", {
    skip: process.platform === "win32",
}, async (t) => {
    const f = await fixture(t);
    await symlink(f.databaseDump, join(f.storage, "linked"));
    await assert.rejects(
        createArchive({
            ...f,
            manifest,
            directories: [{ path: f.storage, prefix: "storage" }],
        }),
        /regular|link/,
    );
    await assert.rejects(stat(f.destination), { code: "ENOENT" });
});

test("cancelled and over-limit creation removes partial output", async (t) => {
    const f = await fixture(t);
    await assert.rejects(
        createArchive({
            ...f,
            manifest,
            directories: [],
            signal: AbortSignal.abort(),
        }),
    );
    await assert.rejects(stat(f.destination), { code: "ENOENT" });
    await assert.rejects(
        createArchive({
            ...f,
            manifest,
            directories: [],
            limits: { maxFiles: 1 },
        }),
        /limit/,
    );
    await assert.rejects(stat(f.destination), { code: "ENOENT" });
});

test("creation rejects an archive placed inside a source directory", async (t) => {
    const f = await fixture(t);
    await assert.rejects(
        createArchive({
            ...f,
            destination: join(f.storage, "recursive.tar.gz"),
            manifest,
            directories: [{ path: f.storage, prefix: "storage" }],
        }),
        /inside/,
    );
    assert.deepEqual(await readdir(f.storage), []);
});

test("empty files are preserved", async (t) => {
    const f = await fixture(t);
    await writeFile(join(f.storage, "empty"), "");
    await createArchive({
        ...f,
        manifest,
        directories: [{ path: f.storage, prefix: "storage" }],
    });
    await extractArchive({
        source: f.destination,
        stagingDirectory: f.stagingDirectory,
    });
    assert.equal(
        (await stat(join(f.stagingDirectory, "storage/empty"))).size,
        0,
    );
});

test("cancellation stops traversal through empty directories immediately", async (t) => {
    const f = await fixture(t);
    for (let index = 0; index < 32; index++)
        await mkdir(join(f.storage, `empty-${index}`));
    const controller = new AbortController();
    const original = fsPromises.opendir;
    let opened = 0;
    t.mock.method(
        fsPromises,
        "opendir",
        async (...args: Parameters<typeof original>) => {
            if (++opened === 3) controller.abort();

            return original(...args);
        },
    );
    syncBuiltinESMExports();
    t.after(() => {
        t.mock.restoreAll();
        syncBuiltinESMExports();
    });
    await assert.rejects(
        createArchive({
            ...f,
            manifest,
            directories: [{ path: f.storage, prefix: "storage" }],
            signal: controller.signal,
        }),
    );
    assert.equal(opened, 3);
    await assert.rejects(stat(f.destination), { code: "ENOENT" });
});
