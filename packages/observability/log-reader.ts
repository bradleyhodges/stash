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

// Leave room for multiple error records in each response
const READ_BYTES = 256 * 1024;

const ROW_LIMIT = 100;

const LEGACY_IDENTITY_LENGTH = 24;

const SHA512_IDENTITY_LENGTH = 86;

const CURSOR_VERSION = 2;

const LOG_STREAMS = ["application", "core"] as const;

export class InvalidLogCursor extends Error {}

/**
 * Merges the web and core streams with a 256 KiB read budget and a 100-entry result limit.
 *
 * @param cursorValue - Pass `null` to begin a snapshot or the previous page's cursor to continue.
 * @param signal - The cancellation signal for the read.
 * @param configuration - Storage and rotation settings for this instance.
 * @param suppliedCredentials - Additional exact credential values to redact before returning entries.
 *
 * @returns Entries ordered by timestamp and ID, with a combined cursor and reset state.
 *
 * @throws {InvalidLogCursor} If the supplied cursor cannot be decoded.
 */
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

    // Match longer credentials first to avoid leaving partial values after replacement
    const credentials = [
        ...new Set([...logEnvironmentCredentials(), ...suppliedCredentials]),
    ]
        .filter(Boolean)
        .sort((left, right) => right.length - left.length);

    // Inventory both streams before either read advances its cursor
    const inventories = await Promise.all(
        LOG_STREAMS.map((stream) =>
            streamFiles(stream, cursors[stream], signal, configuration),
        ),
    );

    // An existing empty file may grow after inspection, so reserve its budget before either read
    const active = Math.max(
        1,
        inventories.filter(({ files }) => files.length).length,
    );

    // A viewer reset clears its whole cache, so refresh both snapshots when either cursor expires
    const refresh = LOG_STREAMS.some((stream, index) => {
        const cursor = cursors[stream];
        const inventory = inventories[index];
        if (!cursor || !inventory?.available) return false;

        const file = findCursorFile(inventory.files, cursor);
        return !file || cursor.offset > file.size;
    });

    const pages = await Promise.all(
        LOG_STREAMS.map((stream, index) => {
            const inventory = inventories[index];
            if (!inventory) throw new Error("Missing log stream inventory");

            return readStream(
                refresh ? null : cursors[stream],
                signal,
                configuration,
                stream,
                inventory.files,
                inventory.available,
                // Legacy web records used a UTF-16 limit and can take up to 192 KiB when encoded
                active === 1
                    ? READ_BYTES
                    : stream === "application"
                      ? 192 * 1024
                      : 64 * 1024,
                Math.floor(ROW_LIMIT / active),
                credentials,
            );
        }),
    );

    // Reset both positions if rotation invalidates either cursor after the inventory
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
                version: CURSOR_VERSION,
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

interface Cursor {
    file: string;
    offset: number;
}

type LogStream = (typeof LOG_STREAMS)[number];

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

/**
 * Reads independent web and core positions and accepts a legacy web-only cursor.
 *
 * @param value - The cursor previously returned to the viewer or `null` for a fresh snapshot.
 *
 * @returns The last acknowledged position for each stream.
 *
 * @throws {InvalidLogCursor} If the cursor envelope or either stream position is malformed.
 */
const decodeStreamCursors = (value: string | null): StreamCursors => {
    if (value === null) return { application: null, core: null };
    if (value.length > 768 || !/^[A-Za-z0-9_-]+$/.test(value))
        throw new InvalidLogCursor();

    try {
        const parsed = JSON.parse(
            Buffer.from(value, "base64url").toString("utf8"),
        );
        // Older clients sent the web position directly before core had its own stream
        if (parsed?.version !== CURSOR_VERSION)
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

/**
 * Validates the untrusted cursor for one stream before it can select a file position.
 *
 * @param value - The cursor token or `null` for a fresh snapshot.
 *
 * @returns The validated identity and byte offset or `null`.
 *
 * @throws {InvalidLogCursor} If the cursor is malformed.
 */
const decode = (value: string | null): Cursor | null => {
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
            ![LEGACY_IDENTITY_LENGTH, SHA512_IDENTITY_LENGTH].includes(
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
};

/**
 * Inventories the configured rotation slots for one stream, rejecting links and non-files.
 *
 * @param stream - The stream whose filenames may be inspected.
 * @param cursor - The current position, used to detect legacy file identities.
 * @param signal - The cancellation signal for the read.
 * @param configuration - The configured directory and rotation count.
 *
 * @returns Files ordered by rotation index, or an unavailable inventory on a storage error.
 */
const streamFiles = async (
    stream: LogStream,
    cursor: Cursor | null,
    signal: AbortSignal,
    configuration: LogConfiguration,
): Promise<{ files: LogFile[]; available: boolean }> => {
    const files: LogFile[] = [];
    const legacy = cursor?.file.length === LEGACY_IDENTITY_LENGTH;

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
            // Missing rotation slots are normal but any other storage error invalidates the inventory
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

/**
 * Derives an opaque file identifier that survives a rename during log rotation.
 *
 * @param stat - Metadata from a fixed log file or its open handle.
 * @param legacy - Compute the older identifier only to resolve an existing cursor.
 *
 * @returns The current identifier or the legacy token used by an existing cursor.
 */
const fileIdentity = (stat: Stats, legacy: boolean = false): string => {
    const identity = `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;

    if (legacy)
        return createHash("sha256")
            .update(identity)
            .digest("base64url")
            .slice(0, LEGACY_IDENTITY_LENGTH);

    return createHash("sha512")
        .update(`stash:log-file:v2\0${identity}`)
        .digest("base64url");
};

/**
 * Reads complete log entries from one process stream within its response budget.
 *
 * @param cursor - The last acknowledged position for this stream.
 * @param signal - The cancellation signal for the read.
 * @param configuration - The directory governing the allowed file paths.
 * @param stream - The process that owns the files.
 * @param files - The matching rotation inventory.
 * @param available - Whether the inventory completed without a storage error.
 * @param byteBudget - The maximum number of bytes to read from this stream.
 * @param rowBudget - The maximum number of valid entries to return.
 * @param credentials - Exact credential values to redact from parsed entries.
 *
 * @returns The entries and continuation state, including a reset when rotation invalidates the position.
 */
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

    // Resume at a valid cursor or read the bounded tail of the current file
    let selected = cursor ? findCursorFile(files, cursor) : files[0];
    let reset = !!cursor && (!selected || cursor.offset > selected.size);
    selected ??= files[0];
    if (!selected) return empty("empty");
    let offset =
        cursor && !reset
            ? cursor.offset
            : Math.max(0, selected.size - byteBudget);

    // Once an archived file is exhausted, continue from the next newer rotation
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

    // A rotation can remove the inventoried file before it is opened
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
        // Recheck the opened file because rotation could have replaced the inventoried path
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

        // A tail snapshot can begin mid-line, so skip to the first complete record boundary
        let start = 0;
        if ((!cursor || reset) && offset > 0) {
            const firstNewline = buffer.indexOf(10, 0);
            start = firstNewline < 0 ? bytesRead : firstNewline + 1;
        }

        // Advance only through complete lines so the next poll can finish a partial write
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
                // Foreign or invalid records are skipped without returning their contents
            }
            start = end + 1;
            consumed = start;
        }

        // Advance past oversized foreign records so one line cannot stall every subsequent poll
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

/**
 * Finds a file in the current rotation inventory by either cursor format.
 *
 * @param files - Available files for the cursor's stream.
 * @param cursor - The viewer's previously acknowledged position.
 *
 * @returns The matching rotation file if it remains available.
 */
const findCursorFile = (
    files: readonly LogFile[],
    cursor: Cursor,
): LogFile | undefined =>
    files.find(
        ({ file, legacyFile }) =>
            cursor.file === file || cursor.file === legacyFile,
    );

const encode = (cursor: Cursor): string =>
    Buffer.from(JSON.stringify(cursor)).toString("base64url");
