import {
    appendFile,
    mkdtemp,
    readdir,
    readFile,
    rename,
    rm,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
    type LogConfiguration,
    logConfiguration,
} from "@repo/observability/log-config";
import {
    InvalidLogCursor,
    readApplicationLogs,
} from "@repo/observability/log-reader";
import {
    parseLogEntry,
    safeErrorDetails,
    safeLogDetails,
} from "@repo/observability/log-record";
import { createApplicationLogger } from "@repo/observability/server";

const directories: string[] = [];
const loggers: ReturnType<typeof createApplicationLogger>[] = [];
async function fixture() {
    const directory = await mkdtemp(join(tmpdir(), "stash-logs-"));
    directories.push(directory);
    return {
        directory,
        fileEnabled: true,
        maxBytes: 1024,
        maxFiles: 3,
        level: "info",
    } satisfies LogConfiguration;
}
const record = (operation = "read") =>
    `${JSON.stringify({
        timestamp: "2026-10-18T12:00:00.000Z",
        level: "error",
        event: "wealth.failed",
        message: "foreign content must not be trusted",
        details: { operation },
    })}\n`;
const read = (config: LogConfiguration, cursor: string | null = null) =>
    readApplicationLogs(cursor, new AbortController().signal, config);
afterEach(async () => {
    for (const item of loggers.splice(0)) item.logger.close();
    for (const directory of directories.splice(0))
        await rm(directory, {
            recursive: true,
            force: true,
            maxRetries: 5,
            retryDelay: 50,
        });
});

describe("application file logs", () => {
    it("drops credentials, identifiers, financial values and arbitrary error text", () => {
        expect(
            safeLogDetails({
                operation: "read",
                code: "23505",
                token: "secret",
                userId: "private",
                amount: 100,
                errorType: "Error",
                method: "GET",
                status: 503,
                nested: { password: "secret" },
            }),
        ).toEqual({
            operation: "read",
            code: "23505",
            errorType: "Error",
            method: "GET",
            status: 503,
        });
        expect(
            safeLogDetails({
                operation: "secret",
                code: "private-token",
                method: "secret",
                status: Infinity,
            }),
        ).toEqual({});
        expect(safeErrorDetails(new Error("account number and SQL"))).toEqual({
            errorType: "Error",
        });
        expect(
            parseLogEntry(
                { ...JSON.parse(record()), password: "private" },
                "row",
            )?.message,
        ).toBe("A financial data operation failed");
        expect(
            parseLogEntry(
                { ...JSON.parse(record()), event: "__proto__" },
                "row",
            ),
        ).toBeNull();
    });
    it("bounds configuration and defaults hosting to stdout only", () => {
        const config = logConfiguration({
            STASH_LOG_MAX_FILES: "90000",
            STASH_LOG_MAX_BYTES: "Infinity",
            VERCEL: "1",
        });
        expect(config.maxFiles).toBe(5);
        expect(config.maxBytes).toBe(10 * 1024 * 1024);
        expect(config.fileEnabled).toBe(false);
    });
    it("reads bounded pages and never replays acknowledged entries", async () => {
        const config = await fixture();
        await writeFile(
            join(config.directory, "application.log"),
            record().repeat(250),
        );
        const first = await read(config);
        expect(first.entries).toHaveLength(100);
        expect(first.hasMore).toBe(true);
        const second = await read(config, first.cursor);
        expect(second.entries).toHaveLength(100);
        expect(second.entries[0]?.id).not.toBe(first.entries[0]?.id);
        const third = await read(config, second.cursor);
        expect(third.entries).toHaveLength(50);
        expect(third.hasMore).toBe(false);
        expect((await read(config, third.cursor)).entries).toEqual([]);
    });
    it("holds incomplete records until the next append and follows rotation", async () => {
        const config = await fixture();
        const path = join(config.directory, "application.log");
        await writeFile(path, record() + record("command").slice(0, -1));
        const first = await read(config);
        expect(first.entries).toHaveLength(1);
        await appendFile(path, "\n");
        await rename(path, join(config.directory, "application1.log"));
        await writeFile(path, record("resolve_user"));
        const second = await read(config, first.cursor);
        expect(second.entries[0]?.details.operation).toBe("command");
        const third = await read(config, second.cursor);
        expect(third.entries[0]?.details.operation).toBe("resolve_user");
        expect(third.reset).toBe(false);
    });
    it("resets expired cursors and rejects malformed or path-shaped cursors", async () => {
        const config = await fixture();
        const path = join(config.directory, "application.log");
        await writeFile(path, record());
        const first = await read(config);
        await rename(path, join(config.directory, "expired.log"));
        await writeFile(path, record("command"));
        expect((await read(config, first.cursor)).reset).toBe(true);
        for (const cursor of [
            "../../secret",
            "a".repeat(201),
            Buffer.from(
                JSON.stringify({ file: "../../secret", offset: 0 }),
            ).toString("base64url"),
        ])
            await expect(read(config, cursor)).rejects.toBeInstanceOf(
                InvalidLogCursor,
            );
    });
    it("does not expose foreign files or records and cancels before reads", async () => {
        const config = await fixture();
        await writeFile(join(config.directory, "private.json"), "private");
        expect((await read(config)).state).toBe("empty");
        await writeFile(
            join(config.directory, "application.log"),
            "sensitive text\n" +
                JSON.stringify({ event: "foreign", message: "secret" }) +
                "\n" +
                record(),
        );
        const page = await read(config);
        expect(page.entries).toHaveLength(1);
        expect(JSON.stringify(page)).not.toContain("secret");
        await expect(
            readApplicationLogs(null, AbortSignal.abort(), config),
        ).rejects.toThrow();
    });
    it("writes JSON to disk and rotates within configured retention", async () => {
        const config = await fixture();
        const app = createApplicationLogger(config);
        loggers.push(app);
        const consoleTransport = app.logger.transports[0];
        if (consoleTransport) consoleTransport.silent = true;
        for (let index = 0; index < 18; index++) {
            app.info("settings.updated", { operation: "settings" });
            await new Promise<void>((resolve) => setTimeout(resolve, 15));
        }
        await vi.waitFor(async () => {
            const files = await readdir(config.directory);
            expect(files).toContain("application2.log");
            expect(files.length).toBeLessThanOrEqual(3);
            const content = await readFile(
                join(config.directory, "application.log"),
                "utf8",
            );
            expect(content).toContain("settings.updated");
        });
        expect(app.fileAvailable()).toBe(true);
    });
    it("keeps stdout available and reports an unusable log directory", async () => {
        const config = await fixture();
        const blocked = join(config.directory, "file-not-directory");
        await writeFile(blocked, "");
        const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
        try {
            const app = createApplicationLogger({
                ...config,
                directory: blocked,
            });
            loggers.push(app);
            expect(app.fileAvailable()).toBe(false);
            expect(app.logger.transports).toHaveLength(1);
            expect(stderr).toHaveBeenCalledWith(
                expect.stringContaining("logs.unavailable"),
            );
        } finally {
            stderr.mockRestore();
        }
    });
    it("detaches a failing file transport without removing stdout", async () => {
        const config = await fixture();
        const app = createApplicationLogger(config);
        loggers.push(app);
        const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
        try {
            const file = app.logger.transports[1];
            expect(file).toBeDefined();
            file?.emit(
                "error",
                Object.assign(new Error("sensitive path"), { code: "ENOSPC" }),
            );
            expect(app.fileAvailable()).toBe(false);
            expect(app.logger.transports).toHaveLength(1);
            expect(stderr).toHaveBeenCalledWith(
                expect.stringContaining("logs.unavailable"),
            );
            expect(stderr.mock.calls.flat().join(" ")).not.toContain(
                "sensitive path",
            );
        } finally {
            stderr.mockRestore();
        }
    });
});
