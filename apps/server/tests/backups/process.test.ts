import assert from "node:assert/strict";
import fsPromises, {
    mkdtemp,
    readFile,
    rm,
    stat,
    writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { type TestContext, test } from "node:test";
import { safeErrorDetails } from "@repo/observability/log-record";
import {
    BackupProcessError,
    runBackupProcess,
} from "../../src/services/backups/process.js";

/** Reserve an unused output path in a directory owned by the test. */
const fixture = async (t: TestContext): Promise<string> => {
    const root = await mkdtemp(join(tmpdir(), "stash-backup-process-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    return join(root, "output");
};

test("database processes stream stdout and drain bounded diagnostics without exposing them", async (t) => {
    const output = await fixture(t);
    const result = await runBackupProcess({
        executable: process.execPath,
        args: [
            "-e",
            'process.stderr.write("private-secret".repeat(100000)); process.stdout.write("complete-dump");',
        ],
        env: {},
        output,
        timeoutMs: 5000,
    });
    assert.equal(await readFile(output, "utf8"), "complete-dump");
    assert.equal(result.hasWarnings, true);
    assert.equal(JSON.stringify(result).includes("private-secret"), false);
});

test("database processes stream binary stdin and discard output if the input fails", async (t) => {
    const output = await fixture(t);
    const args = ["-e", "process.stdin.pipe(process.stdout)"];
    const bytes = Buffer.from([0, 255, 1, 0]);
    await runBackupProcess({
        executable: process.execPath,
        args,
        env: {},
        input: () => Readable.from([bytes]),
        output,
        timeoutMs: 5000,
    });
    assert.deepEqual(await readFile(output), bytes);
    await rm(output);

    const input = async function* () {
        yield bytes;
        throw new Error("Input authentication failed");
    };
    await assert.rejects(
        runBackupProcess({
            executable: process.execPath,
            args,
            env: {},
            input,
            output,
            timeoutMs: 5000,
        }),
        { code: "input_failed" },
    );
    await assert.rejects(stat(output), { code: "ENOENT" });
});

test("an early native exit preserves a failure code and cannot imply authenticated EOF", async () => {
    for (const exitCode of [0, 7])
        await assert.rejects(
            runBackupProcess({
                executable: process.execPath,
                args: ["-e", `process.exit(${exitCode})`],
                env: {},
                input: () => Readable.from([Buffer.alloc(2 * 1024 ** 2)]),
                timeoutMs: 5000,
            }),
            exitCode
                ? { code: "command_failed", exitCode }
                : { code: "input_failed" },
        );
});

test("timeout does not wait for a stalled stdin producer", async (t) => {
    let release: (() => void) | undefined;
    const stalled = new Promise<void>((resolve) => {
        release = resolve;
    });
    t.after(() => release?.());
    const input = async function* () {
        yield Buffer.from("first bytes");
        await stalled;
    };
    const restored = runBackupProcess({
        executable: process.execPath,
        args: ["-e", "process.stdin.resume()"],
        env: {},
        input,
        timeoutMs: 100,
    });
    const watchdog = new Promise<never>((_, reject) => {
        const timer = setTimeout(
            () => reject(new Error("Restore stalled")),
            1000,
        );
        timer.unref();
        t.after(() => clearTimeout(timer));
    });
    await assert.rejects(Promise.race([restored, watchdog]), {
        code: "timeout",
    });
});

test("failed processes discard partial dump and return safe diagnostic codes", async (t) => {
    const output = await fixture(t);
    await assert.rejects(
        runBackupProcess({
            executable: process.execPath,
            args: [
                "-e",
                'process.stdout.write("partial"); process.stderr.write("postgres://secret"); process.exitCode=7;',
            ],
            env: {},
            output,
            timeoutMs: 5000,
        }),
        (error: unknown) => {
            assert.ok(error instanceof BackupProcessError);
            assert.equal(error.code, "command_failed");
            assert.equal(safeErrorDetails(error).error?.exitCode, 7);
            assert.doesNotMatch(
                JSON.stringify(safeErrorDetails(error)),
                /secret|partial/,
            );

            return true;
        },
    );
    await assert.rejects(stat(output), { code: "ENOENT" });
});

test("process timeout and caller cancellation stop work and remove partial files", {
    timeout: 10000,
}, async (t) => {
    const output = await fixture(t);
    const args = [
        "-e",
        'process.stdout.write("partial");setTimeout(()=>process.exit(0),5000);',
    ];
    await assert.rejects(
        runBackupProcess({
            executable: process.execPath,
            args,
            env: {},
            output,
            timeoutMs: 75,
        }),
        (error: unknown) =>
            error instanceof BackupProcessError && error.code === "timeout",
    );
    await assert.rejects(stat(output), { code: "ENOENT" });
    await assert.rejects(
        runBackupProcess({
            executable: process.execPath,
            args,
            env: {},
            output,
            timeoutMs: 5000,
            signal: AbortSignal.timeout(75),
        }),
        (error: unknown) =>
            error instanceof BackupProcessError && error.code === "cancelled",
    );
    await assert.rejects(stat(output), { code: "ENOENT" });
});

test("missing tools and an existing output are safe failures", async (t) => {
    const output = await fixture(t);
    for (const executable of [`${output}-missing`, join(output, "missing")]) {
        await assert.rejects(
            runBackupProcess({
                executable,
                args: [],
                env: {},
                output,
                timeoutMs: 1000,
            }),
            (error: unknown) => {
                assert.ok(error instanceof BackupProcessError);
                assert.equal(error.code, "command_not_found");
                assert.ok(
                    error.cause instanceof Error && "code" in error.cause,
                );
                assert.ok(
                    error.cause.code === "ENOENT" ||
                        error.cause.code === "ENOTDIR",
                );

                return true;
            },
        );
        await assert.rejects(stat(output), { code: "ENOENT" });
    }

    await writeFile(output, "keep");
    await assert.rejects(
        runBackupProcess({
            executable: process.execPath,
            args: ["-e", "process.exit(0)"],
            env: {},
            output,
            timeoutMs: 1000,
        }),
        (error: unknown) => {
            assert.ok(error instanceof BackupProcessError);
            assert.equal(error.code, "output_failed");
            assert.equal((error.cause as NodeJS.ErrnoException).code, "EEXIST");

            return true;
        },
    );
    assert.equal(await readFile(output, "utf8"), "keep");
});

test("output stream failures retain the filesystem cause and remove partial dumps", async (t) => {
    const output = await fixture(t);
    const cause = Object.assign(new Error("database dump disk is full"), {
        code: "ENOSPC",
    });
    const original = fsPromises.open;
    t.mock.method(
        fsPromises,
        "open",
        async (...args: Parameters<typeof original>) => {
            const file = await original(...args);
            t.mock.method(
                file,
                "createWriteStream",
                () =>
                    new Writable({
                        write(_chunk, _encoding, done) {
                            done(cause);
                        },
                    }),
            );

            return file;
        },
    );
    syncBuiltinESMExports();
    try {
        await assert.rejects(
            runBackupProcess({
                executable: process.execPath,
                args: ["-e", 'process.stdout.write("private-dump");'],
                env: {},
                output,
                timeoutMs: 5000,
            }),
            (error: unknown) => {
                assert.ok(error instanceof BackupProcessError);
                assert.equal(error.code, "output_failed");
                assert.equal(error.cause, cause);
                assert.doesNotMatch(
                    JSON.stringify(safeErrorDetails(error)),
                    /private-dump/,
                );

                return true;
            },
        );
        await assert.rejects(stat(output), { code: "ENOENT" });
    } finally {
        t.mock.restoreAll();
        syncBuiltinESMExports();
    }
});
