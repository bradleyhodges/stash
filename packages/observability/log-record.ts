export const logEvents = {
    "application.started": "Application server started",
    "request.failed": "A server request failed",
    "wealth.failed": "A financial data operation failed",
    "property.failed": "A property valuation operation failed",
    "jobs.failed": "A background job operation failed",
    "service.failed": "An application service operation failed",
    "backup.failed": "A backup operation needs attention",
    "notification.failed": "A notification operation needs attention",
    "settings.updated": "Application settings updated",
    "settings.failed": "A settings operation failed",
    "logs.unavailable": "Application log storage is unavailable",
} as const;

export type LogEvent = keyof typeof logEvents;
export type LogLevel = "error" | "warn" | "info" | "debug";

/** A JSON-safe, bounded view of a thrown value with safe driver diagnostics. */
export interface SerializedError {
    name: string;
    message: string;
    code?: string;
    status?: number;
    exitCode?: number;
    syscall?: string;
    errno?: string;
    digest?: string;
    stack?: string;
    severity?: string;
    detail?: string;
    hint?: string;
    position?: string;
    where?: string;
    schema?: string;
    table?: string;
    column?: string;
    dataType?: string;
    constraint?: string;
    routine?: string;
    issues?: unknown;
    cause?: SerializedError | string;
    errors?: SerializedError[];
}
export interface LogDetails {
    operation?: string;
    code?: string;
    errorType?: string;
    method?: string;
    status?: number;
    path?: string;
    route?: string;
    routeType?: string;
    source?: string;
    error?: SerializedError;
    context?: Record<string, unknown>;
}
export interface ApplicationLogEntry {
    id: string;
    timestamp: string;
    level: LogLevel;
    event: LogEvent;
    message: string;
    details: LogDetails;
}
export interface ApplicationLogPage {
    entries: ApplicationLogEntry[];
    cursor: string | null;
    reset: boolean;
    hasMore: boolean;
    state: "ready" | "empty" | "unavailable";
}

const methods = new Set([
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "HEAD",
    "OPTIONS",
]);
const redacted = "[redacted]";
/** Values under these keys are credentials, never diagnostics. */
const sensitiveKey =
    /pass(word|phrase)?|secret|token|authori[sz]ation|cookie|api[-_]?key|private[-_]?key|encryption|credential|signature|session[-_]?id|^(iban|card(number)?|cvv|cvc|pan)$/i;
const limits = {
    text: 2_000,
    long: 8_000,
    items: 50,
    keys: 50,
    depth: 4,
    errorDepth: 3,
    /** Reserve one KiB for the logger's timestamp/event envelope within the 48 KiB UTF-8 record cap. */
    record: 47 * 1024,
};

function truncate(value: string, max: number) {
    return value.length > max
        ? `${value.slice(0, max)}… [${value.length - max} more characters]`
        : value;
}

/** Strips credentials embedded in connection strings, auth headers and JWTs. */
export function redactText(
    value: string,
    max: number = limits.text,
    credentials: readonly string[] = [],
) {
    // Remove exact configured secrets before truncation can expose a partial credential.
    let sanitized = value;
    for (const credential of credentials)
        if (credential) sanitized = sanitized.replaceAll(credential, redacted);

    return truncate(
        sanitized
            .replace(/(\w+:\/\/)[^/\s:@]+:[^/\s@]+@/g, `$1${redacted}@`)
            .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, `$1 ${redacted}`)
            .replace(
                /([?&](?:access[-_]?token|api[-_]?key|token|secret|password|signature)=)[^&#\s]+/gi,
                `$1${redacted}`,
            )
            .replace(
                /(\b(?:password|passwd|secret|api[-_]?key|(?:access[-_]?)?token)\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&#]+)/gi,
                `$1${redacted}`,
            )
            .replace(
                /(https:\/\/(?:[\w-]+\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/)[^/?#\s]+/gi,
                `$1${redacted}`,
            )
            .replace(/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, redacted),
        max,
    );
}

/** Converts arbitrary context into bounded JSON with credential-shaped keys removed. */
export function sanitizeValue(
    value: unknown,
    depth = 0,
    seen = new WeakSet<object>(),
    credentials: readonly string[] = [],
): unknown {
    if (value === null || value === undefined) return null;
    switch (typeof value) {
        case "string":
            return redactText(value, limits.text, credentials);
        case "number":
            return Number.isFinite(value) ? value : String(value);
        case "boolean":
            return value;
        case "bigint":
            return value.toString();
        case "function":
        case "symbol":
            return `[${typeof value}]`;
    }
    const object = value;
    if (object instanceof Date)
        return Number.isFinite(object.getTime())
            ? object.toISOString()
            : "Invalid Date";
    if (ArrayBuffer.isView(object))
        return `[binary ${object.byteLength} bytes]`;
    if (object instanceof Error)
        return serializeError(object, limits.errorDepth, credentials);
    if (seen.has(object)) return "[circular]";
    if (depth >= limits.depth) return "[truncated]";
    seen.add(object);
    if (object instanceof Map || object instanceof Set)
        return sanitizeValue([...object], depth, seen, credentials);
    if (Array.isArray(object)) {
        const items = object
            .slice(0, limits.items)
            .map((item) => sanitizeValue(item, depth + 1, seen, credentials));
        if (object.length > limits.items)
            items.push(`[${object.length - limits.items} more items]`);

        return items;
    }
    const output: Record<string, unknown> = {};
    const entries = Object.entries(object);
    for (const [key, item] of entries.slice(0, limits.keys))
        output[key] = sensitiveKey.test(key)
            ? redacted
            : sanitizeValue(item, depth + 1, seen, credentials);
    if (entries.length > limits.keys)
        output["…"] = `${entries.length - limits.keys} more keys`;

    return output;
}

function field(source: Record<string, unknown>, ...keys: string[]) {
    for (const key of keys) {
        const value = source[key];
        if (typeof value === "string" && value) return value;
        if (typeof value === "number" && Number.isFinite(value))
            return String(value);
    }

    return undefined;
}

const errorFields = {
    code: "code",
    digest: "digest",
    severity: "severity",
    detail: "detail",
    hint: "hint",
    position: "position",
    where: "where",
    schema: "schema_name",
    table: "table_name",
    column: "column_name",
    dataType: "data_type_name",
    constraint: "constraint_name",
    routine: "routine",
    syscall: "syscall",
    errno: "errno",
} as const;

/** Native JSON parse errors may embed a response excerpt; retain the failure and location without that body. */
const redactErrorText = (
    value: string,
    name: string,
    max = limits.text,
    credentials: readonly string[] = [],
): string =>
    redactText(
        name === "SyntaxError"
            ? value.replace(
                  /(,\s*)[\s\S]*(\s+is not valid JSON)/g,
                  "$1[response excerpt omitted]$2",
              )
            : value,
        max,
        credentials,
    );

/** Preserve error structure and SQLSTATE diagnostics while omitting database values. */
export function serializeError(
    error: unknown,
    depth = 0,
    credentials: readonly string[] = [],
): SerializedError {
    if (!error || typeof error !== "object")
        return {
            name: typeof error,
            message: redactText(String(error), limits.text, credentials),
        };
    const source = error as Record<string, unknown>;
    const constructorName = error.constructor?.name;
    const name = redactText(
        field(source, "name") ??
            (constructorName && constructorName !== "Object"
                ? constructorName
                : "Error"),
        100,
        credentials,
    );
    // Database messages and their attached detail can embed application data.
    const sqlState = field(source, "code");
    const databaseError =
        name === "PostgresError" ||
        name === "DrizzleQueryError" ||
        typeof field(source, "query", "sql") === "string" ||
        (sqlState !== undefined &&
            /^[A-Z0-9]{5}$/.test(sqlState) &&
            /\d/.test(sqlState));
    const result: SerializedError = {
        name,
        message: databaseError
            ? "Database operation failed"
            : redactErrorText(
                  field(source, "message") ?? String(error),
                  name,
                  limits.text,
                  credentials,
              ),
    };
    for (const [key, sourceKey] of Object.entries(errorFields)) {
        if (
            databaseError &&
            (key === "detail" || key === "where" || key === "hint")
        )
            continue;
        // Accept both driver names and the serialised names read back from disk.
        const value = field(source, sourceKey, key);
        if (value)
            result[key as keyof typeof errorFields] = redactText(
                value,
                limits.text,
                credentials,
            );
    }
    const status = source.status ?? source.statusCode;
    if (typeof status === "number" && Number.isInteger(status))
        result.status = status;
    if (
        typeof source.exitCode === "number" &&
        Number.isInteger(source.exitCode)
    )
        result.exitCode = source.exitCode;
    if (Array.isArray(source.issues))
        result.issues = sanitizeValue(
            source.issues,
            1,
            new WeakSet(),
            credentials,
        );
    if (typeof source.stack === "string") {
        // A database stack starts with the original message before its frames.
        const stack = databaseError
            ? source.stack
                  .split("\n")
                  .filter((line) => line.trimStart().startsWith("at "))
                  .join("\n")
            : source.stack;
        result.stack = redactErrorText(
            stack,
            result.name,
            limits.long,
            credentials,
        );
    }
    if (depth < limits.errorDepth) {
        if (source.cause !== undefined && source.cause !== null)
            result.cause =
                typeof source.cause === "object"
                    ? serializeError(source.cause, depth + 1, credentials)
                    : redactText(
                          String(source.cause),
                          limits.text,
                          credentials,
                      );
        if (Array.isArray(source.errors) && source.errors.length)
            result.errors = source.errors
                .slice(0, 10)
                .map((item) => serializeError(item, depth + 1, credentials));
    }

    return result;
}

function boundedText(
    value: unknown,
    max = limits.text,
    credentials: readonly string[] = [],
) {
    return typeof value === "string" && value
        ? redactText(value, max, credentials)
        : undefined;
}

const encoder = new TextEncoder();
const size = (value: unknown) =>
    encoder.encode(JSON.stringify(value)).byteLength;

/** Drops the least useful fields first so a record always fits one reader chunk. */
function bound(details: LogDetails): LogDetails {
    if (size(details) <= limits.record) return details;
    // A large context must not displace the exception that explains the failure.
    if (details.context)
        details.context = { omitted: "context exceeded the record limit" };
    if (size(details) <= limits.record) return details;
    if (details.error) {
        const { cause: _cause, errors: _errors, ...error } = details.error;
        details.error = {
            ...error,
            stack: error.stack && truncate(error.stack, limits.text),
        };
    }
    if (size(details) > limits.record && details.error)
        details.error = {
            name: details.error.name,
            message: details.error.message,
            code: details.error.code,
            stack: details.error.stack,
        };
    if (size(details) > limits.record && details.error)
        delete details.error.stack;
    // Even escaped lone surrogates must remain bounded; keep the diagnostic identity if text still exceeds the byte cap.
    if (size(details) > limits.record)
        return {
            operation: details.operation,
            code: details.code,
            errorType: details.errorType,
            method: details.method,
            status: details.status,
            source: details.source && truncate(details.source, 256),
            error: details.error && {
                name: details.error.name,
                message: truncate(details.error.message, 512),
                code: details.error.code,
            },
            context: { omitted: "diagnostics exceeded the UTF-8 record limit" },
        };

    return details;
}

/** Normalises details for the administrator log: bounded, JSON-safe and credential-free. */
export function safeLogDetails(
    input: unknown,
    credentials: readonly string[] = [],
): LogDetails {
    if (!input || typeof input !== "object") return {};
    const source = input as Record<string, unknown>;
    const details: LogDetails = {};
    if (
        typeof source.operation === "string" &&
        /^[A-Za-z0-9_.:/-]{1,100}$/.test(source.operation)
    )
        details.operation = source.operation;
    const code = boundedText(source.code, 100, credentials);
    if (code) details.code = code;
    const errorType = boundedText(source.errorType, 100, credentials);
    if (errorType) details.errorType = errorType;
    if (typeof source.method === "string" && methods.has(source.method))
        details.method = source.method;
    if (
        typeof source.status === "number" &&
        Number.isInteger(source.status) &&
        source.status >= 100 &&
        source.status <= 599
    )
        details.status = source.status;
    for (const key of ["path", "route", "routeType", "source"] as const) {
        const value = boundedText(source[key], limits.text, credentials);
        if (value) details[key] = value;
    }
    if (source.error && typeof source.error === "object")
        details.error = serializeError(source.error, 0, credentials);
    if (source.context && typeof source.context === "object") {
        const context = sanitizeValue(
            source.context,
            1,
            new WeakSet(),
            credentials,
        );
        if (context && typeof context === "object" && !Array.isArray(context))
            details.context = context as Record<string, unknown>;
    }

    return bound(details);
}

/** Summary fields plus the full serialised error under `error`. */
export function safeErrorDetails(
    error: unknown,
    credentials: readonly string[] = [],
): LogDetails {
    if (error === undefined || error === null) return {};
    const serialized = serializeError(error, 0, credentials);

    return {
        errorType: serialized.name,
        code: serialized.code,
        error: serialized,
    };
}

/** Reapply exact-credential redaction when reading records from any writer. */
export const parseLogEntry = (
    value: unknown,
    id: string,
    credentials: readonly string[] = [],
): ApplicationLogEntry | null => {
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    if (
        typeof record.event !== "string" ||
        !Object.hasOwn(logEvents, record.event) ||
        typeof record.timestamp !== "string" ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(record.timestamp) ||
        !Number.isFinite(Date.parse(record.timestamp)) ||
        !["error", "warn", "info", "debug"].includes(String(record.level))
    )
        return null;
    const event = record.event as LogEvent;

    return {
        id,
        timestamp: record.timestamp,
        level: record.level as LogLevel,
        event,
        message: logEvents[event],
        details: safeLogDetails(record.details, credentials),
    };
};
