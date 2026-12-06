import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    rename,
    rm,
    symlink,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { promisify } from "node:util";

import { servicePaths } from "../../src/services/paths.js";
import {
    openRecoveryFiles,
    prepareRecoveryFiles,
} from "../../src/services/recovery/files.js";

/** Real temporary directories exercise renames without touching configured application paths. */
const fixture = async (t: { after(callback: () => Promise<void>): void }) => {
    const base = await mkdtemp(join(tmpdir(), "stash-recovery-files-"));
    t.after(() => rm(base, { recursive: true, force: true }));
    const storage = join(base, "storage"),
        application = join(base, "application"),
        source = join(base, "source"),
        appSource = join(base, "app-source");
    for (const directory of [storage, application, source, appSource])
        await mkdir(directory);
    await mkdir(join(storage, "photos"));
    await writeFile(join(storage, "photos", "old.png"), Buffer.from([1, 2, 3]));
    await writeFile(join(storage, "remove.txt"), "previous");
    await mkdir(join(source, "photos"));
    await writeFile(
        join(source, "photos", "restored.png"),
        Buffer.from([4, 5, 6, 0, 255]),
    );
    await writeFile(join(source, "new.txt"), "restored");
    await mkdir(join(application, "pro"));
    await writeFile(
        join(application, "pro", "identity.json"),
        "current-instance",
    );
    await mkdir(join(appSource, "pro"));
    await writeFile(
        join(appSource, "pro", "identity.json"),
        "archived-instance",
    );
    await writeFile(join(appSource, "custom.json"), "restored-custom-data");
    const options = {
        journalDirectory: join(base, "recovery"),
        roots: [
            { target: storage },
            { target: application, preserve: ["pro"] },
        ],
    };
    return {
        base,
        storage,
        application,
        source,
        appSource,
        options,
        prepare: () =>
            prepareRecoveryFiles({
                ...options,
                id: randomUUID(),
                sources: [source, appSource],
                signal: AbortSignal.timeout(5000),
            }),
    };
};

test("recovery sources must be separate from live roots and the recovery journal", async (t) => {
    const f = await fixture(t);
    await mkdir(f.options.journalDirectory);
    for (const source of [
        f.base,
        f.storage,
        join(f.storage, "photos"),
        f.options.journalDirectory,
    ])
        await assert.rejects(
            prepareRecoveryFiles({
                ...f.options,
                id: randomUUID(),
                sources: [source, null],
                signal: AbortSignal.timeout(5000),
            }),
            /sources overlap/,
        );
    assert.deepEqual(await readdir(f.options.journalDirectory), []);
});

test("streamed files go directly into the journal workspace and preserve the live Pro state on rollback", async (t) => {
    const f = await fixture(t);
    const id = randomUUID();
    const asset = Buffer.from([4, 5, 6, 0, 255]);
    const transaction = await prepareRecoveryFiles({
        ...f.options,
        roots: [
            { target: f.storage, archiveRoot: "storage" },
            {
                target: f.application,
                archiveRoot: "application",
                preserve: ["pro"],
            },
        ],
        id,
        sources: async (receive) => {
            await receive({
                root: "storage",
                path: "photos/restored.png",
                size: asset.length,
                stream: Readable.from([asset]),
            });
            await receive({
                root: "application",
                path: "PRO/.stash-restore-legacy/identity.json",
                size: 8,
                stream: Readable.from([Buffer.from("archived")]),
            });
        },
        signal: AbortSignal.timeout(5000),
    });
    const pending = join(f.storage, `.stash-restore-${id}`, "new");
    assert.deepEqual(
        await readFile(join(pending, "photos/restored.png")),
        asset,
    );
    assert.equal(
        await readFile(join(f.application, "pro/identity.json"), "utf8"),
        "current-instance",
    );
    await transaction.install(AbortSignal.timeout(5000));
    assert.deepEqual(
        await readFile(join(f.storage, "photos/restored.png")),
        asset,
    );
    await transaction.rollback();
    assert.equal(await openRecoveryFiles(f.options), null);
    assert.deepEqual(
        await readFile(join(f.storage, "photos/old.png")),
        Buffer.from([1, 2, 3]),
    );
});

test("portable archives keep separate nested directory names on case-sensitive storage", async (t) => {
    const f = await fixture(t);
    const id = randomUUID();
    // A different spelling must not be treated as a collision on Linux.
    const replay = await prepareRecoveryFiles({
        ...f.options,
        roots: [
            { target: f.storage, archiveRoot: "storage" },
            { target: f.application, archiveRoot: "application" },
        ],
        id,
        sources: async (receive) => {
            for (const [path, value] of [
                ["photos/Folder/first.txt", "first"],
                ["photos/folder/second.txt", "second"],
            ]) {
                const contents = Buffer.from(value);
                await receive({
                    root: "storage",
                    path,
                    size: contents.length,
                    stream: Readable.from([contents]),
                });
            }
        },
        signal: AbortSignal.timeout(5000),
    });
    const pending = join(f.storage, `.stash-restore-${id}`, "new/photos");
    assert.equal(
        await readFile(join(pending, "Folder/first.txt"), "utf8"),
        "first",
    );
    assert.equal(
        await readFile(join(pending, "folder/second.txt"), "utf8"),
        "second",
    );
    await replay.rollback();
});

test("a failed archive replay discards files it already staged and leaves live data alone", async (t) => {
    const f = await fixture(t);
    const id = randomUUID();
    const bytes = Buffer.from("new content");
    await assert.rejects(
        prepareRecoveryFiles({
            ...f.options,
            roots: [
                { target: f.storage, archiveRoot: "storage" },
                { target: f.application, archiveRoot: "application" },
            ],
            id,
            sources: async (receive) => {
                await receive({
                    root: "storage",
                    path: "remove.txt",
                    size: bytes.length,
                    stream: Readable.from([bytes]),
                });
                throw new Error("Recovery archive authentication failed");
            },
            signal: new AbortController().signal,
        }),
        /archive authentication failed/,
    );

    assert.equal(await openRecoveryFiles(f.options), null);
    assert.deepEqual((await readdir(f.storage)).sort(), [
        "photos",
        "remove.txt",
    ]);
    assert.equal(
        await readFile(join(f.storage, "remove.txt"), "utf8"),
        "previous",
    );
});

test("service paths reject overlapping roots through an existing directory alias", async (t) => {
    const f = await fixture(t);
    const alias = join(f.base, "alias");
    await symlink(f.base, alias, "junction");
    assert.throws(
        () =>
            servicePaths({
                STASH_DATA_DIR: f.base,
                STASH_STORAGE_DIR: join(alias, "application", "storage"),
            }),
        /must use separate directories/,
    );
});

test("staging preserves live files; committed replacement preserves the new instance Pro identity", async (t) => {
    const f = await fixture(t);
    const candidate = await f.prepare();
    assert.equal(
        await readFile(join(f.storage, "remove.txt"), "utf8"),
        "previous",
    );
    assert.equal(
        await readFile(join(f.application, "pro", "identity.json"), "utf8"),
        "current-instance",
    );
    await candidate.install(AbortSignal.timeout(5000));
    assert.deepEqual(
        await readFile(join(f.storage, "photos", "restored.png")),
        Buffer.from([4, 5, 6, 0, 255]),
    );
    await assert.rejects(readFile(join(f.storage, "remove.txt")), {
        code: "ENOENT",
    });
    assert.equal(
        await readFile(join(f.application, "custom.json"), "utf8"),
        "restored-custom-data",
    );
    const resumed = await openRecoveryFiles(f.options);
    assert.equal(resumed?.id, candidate.id);
    await resumed?.complete();
    assert.deepEqual((await readdir(f.storage)).sort(), ["new.txt", "photos"]);
    assert.equal(
        await readFile(join(f.application, "pro", "identity.json"), "utf8"),
        "current-instance",
    );
    assert.equal(await openRecoveryFiles(f.options), null);
});

test("restart rolls installed files back exactly when the database marker did not commit", async (t) => {
    const f = await fixture(t);
    const candidate = await f.prepare();
    await candidate.install(AbortSignal.timeout(5000));
    await (await openRecoveryFiles(f.options))?.rollback();
    assert.deepEqual((await readdir(f.storage)).sort(), [
        "photos",
        "remove.txt",
    ]);
    assert.deepEqual(
        await readFile(join(f.storage, "photos", "old.png")),
        Buffer.from([1, 2, 3]),
    );
    assert.deepEqual(await readdir(f.application), ["pro"]);
    assert.equal(await openRecoveryFiles(f.options), null);
});

test("restart restores a partially renamed root without relying on a completed-step counter", async (t) => {
    const f = await fixture(t);
    const candidate = await f.prepare();
    const work = join(f.storage, `.stash-restore-${candidate.id}`);
    await rename(join(f.storage, "photos"), join(work, "old", "photos"));
    await rename(join(work, "new", "photos"), join(f.storage, "photos"));
    await rename(
        join(f.storage, "remove.txt"),
        join(work, "old", "remove.txt"),
    );
    await (await openRecoveryFiles(f.options))?.rollback();
    assert.deepEqual(
        await readFile(join(f.storage, "photos", "old.png")),
        Buffer.from([1, 2, 3]),
    );
    assert.equal(
        await readFile(join(f.storage, "remove.txt"), "utf8"),
        "previous",
    );
    assert.deepEqual((await readdir(f.storage)).sort(), [
        "photos",
        "remove.txt",
    ]);
});

test("changed live entries and cancellation cannot begin a file replacement", async (t) => {
    const f = await fixture(t);
    const candidate = await f.prepare();
    await assert.rejects(candidate.install(AbortSignal.abort()));
    await writeFile(join(f.storage, "concurrent.txt"), "new writer");
    await assert.rejects(
        candidate.install(AbortSignal.timeout(5000)),
        /changed before installation/,
    );
    await candidate.rollback();
    assert.equal(
        await readFile(join(f.storage, "concurrent.txt"), "utf8"),
        "new writer",
    );
    assert.equal(
        await readFile(join(f.storage, "remove.txt"), "utf8"),
        "previous",
    );
});

test("roots cannot be substituted or overlap the recovery journal", async (t) => {
    const f = await fixture(t);
    const candidate = await f.prepare();
    await assert.rejects(
        openRecoveryFiles({
            ...f.options,
            roots: [{ target: join(f.base, "other") }, f.options.roots[1]],
        }),
        /roots changed/,
    );
    await assert.rejects(
        prepareRecoveryFiles({
            ...f.options,
            journalDirectory: join(f.storage, "journal"),
            id: randomUUID(),
            sources: [f.source, f.appSource],
            signal: AbortSignal.timeout(5000),
        }),
        /overlap/,
    );
    await candidate.rollback();
});

test("partial cleanup remains resumable after the commit decision is durable", async (t) => {
    const f = await fixture(t);
    const candidate = await f.prepare();
    await candidate.install(AbortSignal.timeout(5000));
    const path = join(f.options.journalDirectory, "files.json");
    const journal = JSON.parse(await readFile(path, "utf8"));
    journal.phase = "committed";
    await writeFile(path, JSON.stringify(journal));
    await rm(join(f.storage, `.stash-restore-${candidate.id}`), {
        recursive: true,
    });
    const resumed = await openRecoveryFiles(f.options);
    assert.ok(resumed);
    await assert.rejects(resumed.rollback(), /cannot roll back/);
    await resumed.complete();
    assert.equal(await openRecoveryFiles(f.options), null);
    assert.equal(
        await readFile(join(f.storage, "new.txt"), "utf8"),
        "restored",
    );
});

for (const phase of ["committed", "rolled_back"] as const) {
    test(`restart resumes ${phase} cleanup after the internal owner marker was deleted`, async (t) => {
        const f = await fixture(t);
        const candidate = await f.prepare();
        if (phase === "committed") {
            await candidate.install(AbortSignal.timeout(5000));
        }

        // A recursive cleanup can remove owner.json before old/new data is gone.
        const path = join(f.options.journalDirectory, "files.json");
        const journal = JSON.parse(await readFile(path, "utf8"));
        journal.phase = phase;
        await writeFile(path, JSON.stringify(journal));
        await rm(
            join(f.storage, `.stash-restore-${candidate.id}`, "owner.json"),
        );
        const resumed = await openRecoveryFiles(f.options);
        assert.ok(resumed);
        if (phase === "committed") await resumed.complete();
        else await resumed.rollback();

        assert.equal(await openRecoveryFiles(f.options), null);
        assert.deepEqual(
            (await readdir(f.storage)).sort(),
            phase === "committed"
                ? ["new.txt", "photos"]
                : ["photos", "remove.txt"],
        );
        assert.equal(
            await readFile(join(f.application, "pro", "identity.json"), "utf8"),
            "current-instance",
        );
    });
}

test("preparing cleanup uses the external workspace identity after an interrupted owner-marker write", async (t) => {
    const f = await fixture(t);
    const candidate = await f.prepare();
    const path = join(f.options.journalDirectory, "files.json");
    const journal = JSON.parse(await readFile(path, "utf8"));
    journal.phase = "preparing";
    await writeFile(path, JSON.stringify(journal));
    const work = join(f.storage, `.stash-restore-${candidate.id}`);
    await rm(join(work, "owner.json"));
    await writeFile(
        join(work, ".metadata-interrupted.tmp"),
        "partial metadata",
    );

    const resumed = await openRecoveryFiles(f.options);
    assert.ok(resumed);
    await resumed.rollback();
    assert.equal(await openRecoveryFiles(f.options), null);
    assert.deepEqual((await readdir(f.storage)).sort(), [
        "photos",
        "remove.txt",
    ]);
    assert.equal(
        await readFile(join(f.storage, "remove.txt"), "utf8"),
        "previous",
    );
});

test("case aliases of preserved Pro credentials never replace the current instance identity", async (t) => {
    const f = await fixture(t);
    const source = join(f.base, "uppercase-source");
    await mkdir(join(source, "PRO"), { recursive: true });
    await writeFile(join(source, "PRO", "identity.json"), "archived-instance");
    const candidate = await prepareRecoveryFiles({
        ...f.options,
        roots: [
            { target: f.storage },
            { target: f.application, preserve: ["PrO"] },
        ],
        id: randomUUID(),
        sources: [f.source, source],
        signal: AbortSignal.timeout(5000),
    });
    await candidate.install(AbortSignal.timeout(5000));
    await candidate.complete();
    assert.deepEqual(await readdir(f.application), ["pro"]);
    assert.equal(
        await readFile(join(f.application, "pro", "identity.json"), "utf8"),
        "current-instance",
    );
});

test("case-colliding source and live names are rejected before rollback data can be overwritten", async (t) => {
    const f = await fixture(t);
    await writeFile(join(f.storage, "case.txt"), "original");
    await writeFile(join(f.source, "CASE.txt"), "replacement");
    await assert.rejects(f.prepare(), /case|collision|collid/i);
    assert.equal(
        await readFile(join(f.storage, "case.txt"), "utf8"),
        "original",
    );
    assert.equal(await openRecoveryFiles(f.options), null);
    assert.deepEqual((await readdir(f.storage)).sort(), [
        "case.txt",
        "photos",
        "remove.txt",
    ]);
});

test("failed staging cleans its private work without following a source symlink", async (t) => {
    const f = await fixture(t);
    const outside = join(f.base, "outside");
    await mkdir(outside);
    await writeFile(join(outside, "keep.txt"), "unchanged");
    await symlink(
        outside,
        join(f.source, "escape"),
        process.platform === "win32" ? "junction" : "dir",
    );
    await assert.rejects(f.prepare(), /unsupported file/);
    assert.deepEqual((await readdir(f.storage)).sort(), [
        "photos",
        "remove.txt",
    ]);
    assert.equal(
        await readFile(join(outside, "keep.txt"), "utf8"),
        "unchanged",
    );
    assert.equal(await openRecoveryFiles(f.options), null);
});

test("cancellation stops per-entry journal writes and cleans staged work without changing live files", async () => {
    const { stdout } = await promisify(execFile)(
        process.execPath,
        [
            "--import",
            "tsx",
            "--conditions=react-server",
            "--experimental-test-module-mocks",
            "--input-type=module",
            "--eval",
            `
                import assert from "node:assert/strict";
                import { randomUUID } from "node:crypto";
                import * as fs from "node:fs/promises";
                import { tmpdir } from "node:os";
                import { join, resolve, sep } from "node:path";
                import { mock } from "node:test";

                const controller = new AbortController();
                let entryWrites = 0;
                mock.module("node:fs/promises", { namedExports: { ...fs, open: async (...args) => {
                    if (String(args[0]).includes(sep + "entries" + sep) && args[1] === "wx") {
                        entryWrites++;
                        if (entryWrites === 1) controller.abort(new Error("test cancellation"));
                    }
                    return fs.open(...args);
                } } });
                const { prepareRecoveryFiles, openRecoveryFiles } = await import("./src/services/recovery/files.ts");
                const base = await fs.mkdtemp(join(tmpdir(), "stash-recovery-cancel-"));
                try {
                    const target = join(base, "target");
                    await fs.mkdir(target);
                    for (let i = 0; i < 25; i++) await fs.writeFile(join(target, "file-" + i + ".txt"), "original");
                    const options = { journalDirectory: join(base, "journal"), roots: [{ target }] };
                    await assert.rejects(prepareRecoveryFiles({ ...options, sources: [null], id: randomUUID(), signal: controller.signal }), /test cancellation/);
                    assert.equal(entryWrites, 1, "No later journal entry may be written after cancellation");
                    assert.equal((await fs.readdir(target)).length, 25);
                    assert.equal(await openRecoveryFiles(options), null);
                    for (let i = 0; i < 25; i++) assert.equal(await fs.readFile(join(target, "file-" + i + ".txt"), "utf8"), "original");
                    console.log("cancelled-after-one-entry");
                } finally {
                    if (!resolve(base).startsWith(resolve(tmpdir()) + sep)) throw new Error("Unexpected fixture path");
                    await fs.rm(base, { recursive: true, force: true });
                }
            `,
        ],
        {
            cwd: new URL("../../", import.meta.url),
            timeout: 15_000,
            windowsHide: true,
        },
    );
    assert.equal(stdout.trim(), "cancelled-after-one-entry");
});
