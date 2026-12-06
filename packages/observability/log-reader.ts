import "server-only";

import { createHash } from "node:crypto";
import { constants, type Stats } from "node:fs";
import { type FileHandle, lstat, open } from "node:fs/promises";
import { join } from "node:path";

import {
    type LogConfiguration,
    logConfiguration,
    logEnvironmentCredentials,
    logFilename,
} from "./log-config";
import { type ApplicationLogPage, parseLogEntry } from "./log-record";

// Error records carry stacks and SQL, so a chunk must hold several of the largest.
const readBytes = 256 * 1024;
const rowLimit = 100;
const legacyIdentityLength = 24;
const sha512IdentityLength = 86;
interface Cursor {
    file: string;
    offset: number;
}
type LogStream = "application" | "core";
interface StreamCursors {
    application: Cursor | null;
    core: Cursor | null;
}
interface LogFile {
    index: number;
    file: string;
    legacyFile: string | undefined;
    size: number;
}
export class InvalidLogCursor extends Error {}

/**
 * Derive an opaque file identifier that survives a rename during log rotation.
 * @param stat - Metadata from a fixed log file or its open handle.
 * @param legacy - Compute the older identifier only to resolve an existing cursor.
 */
const fileIdentity = (stat: Stats, legacy = false): string => {
    const identity = `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
    if (legacy)
        return createHash("sha256")
            .update(identity)
            .digest("base64url")
            .slice(0, legacyIdentityLength);

    return createHash("sha512")
        .update(`stash:log-file:v2\0${identity}`)
        .digest("base64url");
};

/**
 * Find a file in the current rotation inventory by either cursor format.
 * @param files - Available files for the cursor's stream.
 * @param cursor - The viewer's previously acknowledged position.
 */
const findCursorFile = (
    files: readonly LogFile[],
    cursor: Cursor,
): LogFile | undefined =>
    files.find(
        ({ file, legacyFile }) =>
            cursor.file === file || cursor.file === legacyFile,
    );

function encode(cursor: Cursor) {
    return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}
function decode(value: string | null): Cursor | null {
    if (value === null) return null;
    if (value.length > 200 || !/^[A-Za-z0-9_-]+$/.test(value))
        throw new InvalidLogCursor();
    try {
        const parsed = JSON.parse(
            Buffer.from(value, "base64url").toString("utf8"),
        );
        if (
            !parsed ||
            typeof parsed.file !== "string" ||
            ![legacyIdentityLength, sha512IdentityLength].includes(
                parsed.file.length,
            ) ||
            !/^[A-Za-z0-9_-]+$/.test(parsed.file) ||
            !Number.isSafeInteger(parsed.offset) ||
            parsed.offset < 0 ||
            Object.keys(parsed).length !== 2
        )
            throw new InvalidLogCursor();

        return parsed as Cursor;
    } catch {
        throw new InvalidLogCursor();
    }
}

/** Accept old single-file cursors while keeping each process's position independent. */
const decodeStreamCursors = (value: string | null): StreamCursors => {
    if (value === null) return { application: null, core: null };
    if (value.length > 768 || !/^[A-Za-z0-9_-]+$/.test(value))
        throw new InvalidLogCursor();
    try {
        const parsed = JSON.parse(
            Buffer.from(value, "base64url").toString("utf8"),
        );
        if (parsed?.version !== 2)
            return { application: decode(value), core: null };
        if (
            Object.keys(parsed).length !== 3 ||
            !(
                parsed.application === null ||
                typeof parsed.application === "string"
            ) ||
            !(parsed.core === null || typeof parsed.core === "string")
        )
            throw new InvalidLogCursor();
        return {
            application: decode(parsed.application),
            core: decode(parsed.core),
        };
    } catch {
        throw new InvalidLogCursor();
    }
};

/** Inspect only allowlisted stream names; links and foreign filesystem entries fail closed. */
const streamFiles = async (
    stream: LogStream,
    cursor: Cursor | null,
    signal: AbortSignal,
    configuration: LogConfiguration,
): Promise<{ files: LogFile[]; available: boolean }> => {
    const files: LogFile[] = [];
    const legacy = cursor?.file.length === legacyIdentityLength;
    for (let index = 0; index < configuration.maxFiles; index++) {
        signal.throwIfAborted();
        try {
            const stat = await lstat(
                join(configuration.directory, logFilename(index, stream)),
            );
            if (stat.isSymbolicLink() || !stat.isFile())
                return { files: [], available: false };
            files.push({
                index,
                file: fileIdentity(stat),
                legacyFile: legacy ? fileIdentity(stat, true) : undefined,
                size: stat.size,
            });
        } catch (error) {
            if (
                !(
                    error &&
                    typeof error === "object" &&
                    "code" in error &&
                    error.code === "ENOENT"
                )
            )
                return { files: [], available: false };
        }
    }

    return { files, available: true };
};

/** Read one independently rotated process stream within its share of the response budget. */
const readStream = async (
    cursor: Cursor | null,
    signal: AbortSignal,
    configuration: LogConfiguration,
    stream: LogStream,
    files: LogFile[],
    available: boolean,
    byteBudget: number,
    rowBudget: number,
    credentials: readonly string[],
): Promise<ApplicationLogPage> => {
    const empty = (state: ApplicationLogPage["state"]): ApplicationLogPage => ({
        entries: [],
        cursor: cursor ? encode(cursor) : null,
        reset: false,
        hasMore: false,
        state,
    });
    if (!available) return empty("unavailable");
    signal.throwIfAborted();
    if (!files.length) return empty("empty");
    let selected = cursor ? findCursorFile(files, cursor) : files[0];
    let reset = !!cursor && (!selected || cursor.offset > selected.size);
    selected ??= files[0];
    if (!selected) return empty("empty");
    let offset =
        cursor && !reset
            ? cursor.offset
            : Math.max(0, selected.size - byteBudget);
    if (cursor && !reset && offset === selected.size && selected.index > 0) {
        const index = selected.index;
        const newer = files.filter((file) => file.index < index).at(-1);
        if (newer) {
            selected = newer;
            offset = 0;
        }
    }
    const path = join(
        configuration.directory,
        logFilename(selected.index, stream),
    );
    let handle: FileHandle;
    try {
        handle = await open(
            path,
            constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
        );
    } catch (error) {
        if (
            error &&
            typeof error === "object" &&
            "code" in error &&
            error.code === "ENOENT"
        )
            return {
                ...empty("ready"),
                reset: true,
                cursor: null,
                hasMore: true,
            };
        throw error;
    }
    try {
        const stat = await handle.stat();
        if (!stat.isFile()) return empty("unavailable");
        if (fileIdentity(stat) !== selected.file)
            return {
                ...empty("ready"),
                reset: true,
                cursor: null,
                hasMore: true,
            };
        if (offset > stat.size) {
            offset = 0;
            reset = true;
        }
        const buffer = Buffer.alloc(Math.min(byteBudget, stat.size - offset));
        signal.throwIfAborted();
        const { bytesRead } = await handle.read(
            buffer,
            0,
            buffer.length,
            offset,
        );
        signal.throwIfAborted();
        let start = 0;
        if ((!cursor || reset) && offset > 0) {
            const firstNewline = buffer.indexOf(10, 0);
            start = firstNewline < 0 ? bytesRead : firstNewline + 1;
        }
        const entries: ApplicationLogPage["entries"] = [];
        let consumed = start;
        while (start < bytesRead && entries.length < rowBudget) {
            const end = buffer.indexOf(10, start);
            if (end < 0 || end >= bytesRead) break;
            try {
                const entry = parseLogEntry(
                    JSON.parse(buffer.toString("utf8", start, end)),
                    `${stream}:${selected.file}:${offset + start}`,
                    credentials,
                );
                if (entry) entries.push(entry);
            } catch {
                /* Incomplete or foreign records are never returned to the browser. */
            }
            start = end + 1;
            consumed = start;
        }
        // Skip oversized foreign records rather than pinning the tail to one line forever.
        if (consumed === 0 && bytesRead === byteBudget) consumed = bytesRead;
        const position = offset + consumed;

        return {
            entries,
            cursor: encode({ file: selected.file, offset: position }),
            reset,
            hasMore:
                (position < stat.size && consumed > 0) || selected.index > 0,
            state: stat.size || entries.length ? "ready" : "empty",
        };
    } finally {
        await handle.close();
    }
};

/** Merge fixed core/web streams with independent opaque cursors and a shared 256 KiB/100-row ceiling. */
export const readApplicationLogs = async (
    cursorValue: string | null,
    signal: AbortSignal,
    configuration: LogConfiguration = logConfiguration(),
    suppliedCredentials: readonly string[] = [],
): Promise<ApplicationLogPage> => {
    const cursors = decodeStreamCursors(cursorValue);
    signal.throwIfAborted();
    if (!configuration.fileEnabled)
        return {
            entries: [],
            cursor: cursorValue,
            reset: false,
            hasMore: false,
            state: "unavailable",
        };

    const credentials = [
        ...new Set([...logEnvironmentCredentials(), ...suppliedCredentials]),
    ]
        .filter(Boolean)
        .sort((left, right) => right.length - left.length);
    const streams = ["application", "core"] as const;
    const inventories = await Promise.all(
        streams.map((stream) =>
            streamFiles(stream, cursors[stream], signal, configuration),
        ),
    );
    // An existing empty file may grow after inspection, so reserve its budget before either read starts.
    const active = Math.max(
        1,
        inventories.filter(({ files }) => files.length).length,
    );
    // A viewer reset clears its whole cache, so refresh both snapshots if either retained position has expired.
    const refresh = streams.some((stream, index) => {
        const cursor = cursors[stream];
        const inventory = inventories[index];
        if (!cursor || !inventory?.available) return false;
        const file = findCursorFile(inventory.files, cursor);
        return !file || cursor.offset > file.size;
    });
    const pages = await Promise.all(
        streams.map((stream, index) => {
            const inventory = inventories[index];
            if (!inventory) throw new Error("Missing log stream inventory");
            return readStream(
                refresh ? null : cursors[stream],
                signal,
                configuration,
                stream,
                inventory.files,
                inventory.available,
                // Legacy web records were capped by UTF-16 length and may need up to 192 KiB; new core records are byte-capped.
                active === 1
                    ? readBytes
                    : stream === "application"
                      ? 192 * 1024
                      : 64 * 1024,
                Math.floor(rowLimit / active),
                credentials,
            );
        }),
    );
    // Rotation during open/read requires another bounded snapshot, never an acknowledgement of the other stream alone.
    if (pages.some((page) => page.reset))
        return {
            entries: [],
            cursor: null,
            reset: true,
            hasMore: true,
            state: "ready",
        };
    const [application, core] = pages;
    if (!application || !core) throw new Error("Missing log stream page");

    return {
        entries: pages
            .flatMap((page) => page.entries)
            .sort(
                (left, right) =>
                    left.timestamp.localeCompare(right.timestamp) ||
                    left.id.localeCompare(right.id),
            ),
        cursor: Buffer.from(
            JSON.stringify({
                version: 2,
                application: application.cursor,
                core: core.cursor,
            }),
        ).toString("base64url"),
        reset: refresh,
        hasMore: pages.some((page) => page.hasMore),
        state: pages.some((page) => page.state === "unavailable")
            ? "unavailable"
            : pages.some((page) => page.state === "ready")
              ? "ready"
              : "empty",
    };
};
