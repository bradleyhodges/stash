import { createHash } from "node:crypto";
import {
    appendFile,
    mkdtemp,
    readdir,
    readFile,
    rename,
    rm,
    stat,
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

/** Reproduce a saved pre-upgrade cursor at the current end of a log file. */
const legacyCursor = async (path: string): Promise<string> => {
    const { dev, ino, birthtimeMs, size } = await stat(path);
    const file = createHash("sha256")
        .update(`${dev}:${ino}:${birthtimeMs}`)
        .digest("base64url")
        .slice(0, 24);

    return Buffer.from(JSON.stringify({ file, offset: size })).toString(
        "base64url",
    );
};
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
    it("preserves useful causes and process diagnostics while removing embedded credentials", () => {
        const details = safeErrorDetails(
            Object.assign(
                new Error(
                    "pg_dump failed: password=database-secret; https://host.test/path?api_key=query-secret&mode=safe " +
                        "https://discord.com/api/webhooks/123/webhook-secret",
                    {
                        cause: Object.assign(new Error("open output failed"), {
                            code: "ENOSPC",
                            syscall: "write",
                            errno: -28,
                        }),
                    },
                ),
                { exitCode: 1 },
            ),
        );
        expect(details.error).toMatchObject({
            exitCode: 1,
            cause: {
                message: "open output failed",
                code: "ENOSPC",
                syscall: "write",
                errno: "-28",
            },
        });
        const encoded = JSON.stringify(details);
        expect(encoded).toContain("pg_dump failed");
        expect(encoded).toContain("mode=safe");
        expect(encoded).not.toMatch(
            /database-secret|query-secret|webhook-secret/,
        );
    });

    it("merges independent core and web streams with a shared page bound and independent cursors", async () => {
        const config = await fixture();
        await writeFile(
            join(config.directory, "application.log"),
            record("web").repeat(130),
        );
        await writeFile(
            join(config.directory, "core.log"),
            record("core").repeat(130),
        );
        let page = await read(config);
        expect(page.entries).toHaveLength(100);
        expect(
            new Set(page.entries.map((entry) => entry.details.operation)),
        ).toEqual(new Set(["web", "core"]));
        const entries = [...page.entries];
        while (page.hasMore) {
            page = await read(config, page.cursor);
            expect(page.entries.length).toBeLessThanOrEqual(100);
            entries.push(...page.entries);
        }
        expect(entries).toHaveLength(260);
        expect(new Set(entries.map((entry) => entry.id)).size).toBe(260);
        const saved = JSON.parse(
            Buffer.from(page.cursor ?? "", "base64url").toString("utf8"),
        );
        const webCursor = JSON.parse(
            Buffer.from(saved.application, "base64url").toString("utf8"),
        );
        const { dev, ino, birthtimeMs } = await stat(
            join(config.directory, "application.log"),
        );
        expect(webCursor.file).toBe(
            createHash("sha512")
                .update(`stash:log-file:v2\0${dev}:${ino}:${birthtimeMs}`)
                .digest("base64url"),
        );
        const mixedCursor = Buffer.from(
            JSON.stringify({
                ...saved,
                core: await legacyCursor(join(config.directory, "core.log")),
            }),
        ).toString("base64url");
        await appendFile(
            join(config.directory, "application.log"),
            record("new_web"),
        );
        await rename(
            join(config.directory, "core.log"),
            join(config.directory, "core1.log"),
        );
        await writeFile(join(config.directory, "core.log"), record("new_core"));
        const next = await read(config, mixedCursor);
        expect(
            new Set(next.entries.map((entry) => entry.details.operation)),
        ).toEqual(new Set(["new_web", "new_core"]));
        expect(next.reset).toBe(false);
        expect((await read(config, next.cursor)).entries).toEqual([]);
    });

    it("uses a separate fixed core rotation namespace and returns its records to Application logs", async () => {
        const config = await fixture();
        const core = createApplicationLogger({ ...config, stream: "core" });
        loggers.push(core);
        const consoleTransport = core.logger.transports[0];
        if (consoleTransport) consoleTransport.silent = true;
        core.error("property.failed", {
            operation: "search",
            code: "service_unavailable",
            status: 503,
        });
        await vi.waitFor(async () => {
            expect(await readdir(config.directory)).toContain("core.log");
            const page = await read(config);
            expect(page.entries[0]?.event).toBe("property.failed");
            expect(page.entries[0]?.details.operation).toBe("search");
        });
        expect(await readdir(config.directory)).not.toContain(
            "application.log",
        );
    });

    it("accepts a legacy web cursor without replaying acknowledged web records", async () => {
        const config = await fixture();
        await writeFile(
            join(config.directory, "application.log"),
            record("acknowledged_web"),
        );
        const legacy = await legacyCursor(
            join(config.directory, "application.log"),
        );
        await appendFile(
            join(config.directory, "application.log"),
            record("new_web"),
        );
        await writeFile(join(config.directory, "core.log"), record("core"));
        const page = await read(config, legacy);
        expect(page.reset).toBe(false);
        expect(
            new Set(page.entries.map((entry) => entry.details.operation)),
        ).toEqual(new Set(["new_web", "core"]));
        for (const cursors of [
            { version: 2, application: "../../secret", core: null },
            { version: 2, application: null, core: "not-a-cursor" },
            { version: 2, application: null, core: null, path: "secret" },
        ])
            await expect(
                read(
                    config,
                    Buffer.from(JSON.stringify(cursors)).toString("base64url"),
                ),
            ).rejects.toBeInstanceOf(InvalidLogCursor);
    });

    it("refreshes both stream snapshots when one cursor expires so the viewer reset retains the other stream", async () => {
        const config = await fixture();
        await writeFile(
            join(config.directory, "application.log"),
            record("retained_web"),
        );
        await writeFile(
            join(config.directory, "core.log"),
            record("expired_core"),
        );
        const first = await read(config);
        await rename(
            join(config.directory, "core.log"),
            join(config.directory, "expired.log"),
        );
        await writeFile(
            join(config.directory, "core.log"),
            record("replacement_core"),
        );
        await appendFile(
            join(config.directory, "application.log"),
            record("new_web"),
        );
        const refreshed = await read(config, first.cursor);
        expect(refreshed.reset).toBe(true);
        expect(
            new Set(refreshed.entries.map((entry) => entry.details.operation)),
        ).toEqual(new Set(["retained_web", "new_web", "replacement_core"]));
        expect((await read(config, refreshed.cursor)).entries).toEqual([]);
    });

    it("keeps known fields and redacts credentials in context", () => {
        expect(
            safeLogDetails({
                operation: "read",
                code: "23505",
                token: "secret",
                errorType: "Error",
                method: "GET",
                status: 503,
                context: {
                    userId: "user-1",
                    amount: 100,
                    nested: { password: "secret", apiKey: "secret" },
                },
            }),
        ).toEqual({
            operation: "read",
            code: "23505",
            errorType: "Error",
            method: "GET",
            status: 503,
            context: {
                userId: "user-1",
                amount: 100,
                nested: { password: "[redacted]", apiKey: "[redacted]" },
            },
        });
        expect(
            safeLogDetails({
                operation: "has spaces",
                method: "secret",
                status: Infinity,
            }),
        ).toEqual({});
        expect(
            JSON.stringify(
                safeLogDetails({
                    context: {
                        url: "postgres://stash:hunter2@db:5432/stash",
                        header: "Bearer abc.def.ghi",
                    },
                }),
            ),
        ).not.toMatch(/hunter2|abc\.def/);
    });
    it("captures message, stack, cause and SQL diagnostics from database errors", () => {
        const cause = new Error("connection reset");
        const error = Object.assign(
            new Error('column "nickname" does not exist', { cause }),
            {
                name: "PostgresError",
                code: "42703",
                severity: "ERROR",
                position: "8",
                routine: "errorMissingColumn",
                table_name: "account",
                hint: 'Perhaps you meant "nick_name".',
            },
        );
        // Postgres.js attaches the statement and parameters as non-enumerable properties.
        Object.defineProperties(error, {
            query: { value: "select nickname from account where id = $1" },
            parameters: { value: ["account-1"] },
        });
        const details = safeErrorDetails(error);
        expect(details).toMatchObject({
            errorType: "PostgresError",
            code: "42703",
            error: {
                name: "PostgresError",
                message: "Database operation failed",
                severity: "ERROR",
                position: "8",
                routine: "errorMissingColumn",
                table: "account",
                cause: { name: "Error", message: "connection reset" },
            },
        });
        expect(details.error?.stack).toContain("application-logs.test.ts");
        expect(JSON.stringify(details)).not.toMatch(
            /nickname|nick_name|account-1/,
        );
        // Records read from disk are also sanitized before returning them.
        const serialized = JSON.stringify({
            ...JSON.parse(record()),
            details: {
                ...details,
                error: { ...details.error, parameters: ["old-private-value"] },
            },
        });
        expect(parseLogEntry(JSON.parse(serialized), "row")?.details).toEqual(
            safeLogDetails(details),
        );
    });
    it("bounds oversized records to fit a single reader chunk", () => {
        const details = safeLogDetails({
            ...safeErrorDetails(
                Object.assign(new Error("x".repeat(10_000)), {
                    parameters: Array.from({ length: 200 }, () =>
                        "y".repeat(5_000),
                    ),
                }),
            ),
            context: {
                rows: Array.from({ length: 50 }, () => "z".repeat(3_000)),
            },
        });
        expect(JSON.stringify(details).length).toBeLessThanOrEqual(48 * 1024);
        expect(details.error?.message).toContain("more characters");
    });
    it("keeps the cause when large context exceeds the record budget", () => {
        const details = safeLogDetails({
            ...safeErrorDetails(
                new Error("Query failed", {
                    cause: new Error("connection reset"),
                }),
            ),
            context: Object.fromEntries(
                Array.from({ length: 40 }, (_, index) => [
                    `field${index}`,
                    "x".repeat(2000),
                ]),
            ),
        });
        expect(details.error?.cause).toMatchObject({
            message: "connection reset",
        });
        expect(details.context).toEqual({
            omitted: "context exceeded the record limit",
        });
    });
    it("bounds Unicode diagnostics by UTF-8 bytes rather than JavaScript character count", () => {
        const details = safeLogDetails({
            context: Object.fromEntries(
                Array.from({ length: 23 }, (_, index) => [
                    `field${index}`,
                    "界".repeat(2000),
                ]),
            ),
        });
        const serialized = JSON.stringify({
            timestamp: "2026-11-05T01:00:00.000Z",
            level: "error",
            event: "request.failed",
            details,
        });
        expect(
            new TextEncoder().encode(serialized).byteLength,
        ).toBeLessThanOrEqual(48 * 1024);
    });
    it("keeps legacy large Unicode web records readable beside the new core stream", async () => {
        const config = await fixture();
        const details = {
            context: Object.fromEntries(
                Array.from({ length: 23 }, (_, index) => [
                    `field${index}`,
                    "界".repeat(2000),
                ]),
            ),
        };
        await writeFile(
            join(config.directory, "application.log"),
            `${JSON.stringify({ timestamp: "2026-11-05T01:00:00.000Z", level: "error", event: "request.failed", details })}\n`,
        );
        await writeFile(join(config.directory, "core.log"), record("core"));
        const page = await read(config);
        expect(page.entries).toHaveLength(2);
        expect(
            page.entries.some((entry) => entry.event === "request.failed"),
        ).toBe(true);
    });
    it("rejects foreign events", () => {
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
            const failure = JSON.parse(String(stderr.mock.calls[0]?.[0]));
            expect(failure.details.error).toMatchObject({
                code: "ENOSPC",
                message: "sensitive path",
            });
            expect(failure.details.context.action).toContain("disk space");
        } finally {
            stderr.mockRestore();
        }
    });
});
it("reapplies exact credentials to records read from older writers", () => {
    const saved = "sample-private-value-that-does-not-match-log-patterns";
    const entry = parseLogEntry(
        {
            event: "service.failed",
            level: "error",
            timestamp: "2026-10-23T00:00:00.000Z",
            details: { context: { summary: `Details include ${saved}.` } },
        },
        "row",
        [saved],
    );
    expect(entry?.details?.context?.summary).toBe(
        "Details include [redacted].",
    );
});
