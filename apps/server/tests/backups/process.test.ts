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
import { Writable } from "node:stream";
import { test } from "node:test";
import { safeErrorDetails } from "@repo/observability/log-record";

import {
    BackupProcessError,
    runBackupProcess,
} from "../../src/services/backups/process.js";

async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
    const root = await mkdtemp(join(tmpdir(), "stash-backup-process-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    return join(root, "output");
}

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
    await assert.rejects(
        runBackupProcess({
            executable: join(output, "missing"),
            args: [],
            env: {},
            output,
            timeoutMs: 1000,
        }),
        (error: unknown) => {
            assert.ok(error instanceof BackupProcessError);
            assert.equal(error.code, "command_not_found");
            assert.ok(error.cause instanceof Error);
            assert.equal((error.cause as NodeJS.ErrnoException).code, "ENOENT");

            return true;
        },
    );
    await assert.rejects(stat(output), { code: "ENOENT" });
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
