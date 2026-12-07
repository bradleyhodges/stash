export { LOG_EVENTS as logEvents };

const LOG_EVENTS = {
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

const HTTP_METHODS = new Set([
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "HEAD",
    "OPTIONS",
]);

const REDACTED = "[redacted]";

/** Values under these keys are credentials, never diagnostics. */
const SENSITIVE_KEY_PATTERN =
    /pass(word|phrase)?|secret|token|authori[sz]ation|cookie|api[-_]?key|private[-_]?key|encryption|credential|signature|session[-_]?id|^(iban|card(number)?|cvv|cvc|pan)$/i;

const LOG_LIMITS = {
    text: 2_000,
    long: 8_000,
    items: 50,
    keys: 50,
    depth: 4,
    errorDepth: 3,
    // Reserve one KiB for the logger's envelope within the 48 KiB UTF-8 record cap
    record: 47 * 1024,
};

const ERROR_FIELDS = {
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

const encoder = new TextEncoder();

export type LogEvent = keyof typeof LOG_EVENTS;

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

/**
 * Validates and redacts details for the administrator log.
 *
 * @param input - The untrusted details supplied by a writer or decoded from disk.
 * @param credentials - Exact credential values to redact from diagnostic text.
 *
 * @returns The allowed diagnostic fields within the log record's byte budget.
 */
export const safeLogDetails = (
    input: unknown,
    credentials: readonly string[] = [],
): LogDetails => {
    if (!input || typeof input !== "object") return {};

    // Accept only recognized fields and check the format of request metadata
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
    if (typeof source.method === "string" && HTTP_METHODS.has(source.method))
        details.method = source.method;
    if (
        typeof source.status === "number" &&
        Number.isInteger(source.status) &&
        source.status >= 100 &&
        source.status <= 599
    )
        details.status = source.status;

    for (const key of ["path", "route", "routeType", "source"] as const) {
        const value = boundedText(source[key], LOG_LIMITS.text, credentials);
        if (value) details[key] = value;
    }

    // Apply error-specific redaction and sanitize optional diagnostic context recursively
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
};

/**
 * Gives structured log callers the primary error fields alongside the redacted error.
 *
 * @param error - The thrown value to report if present.
 * @param credentials - Exact credential values to redact during serialization.
 *
 * @returns The error type, code and structured diagnostic, or empty details when there is no error.
 */
export const safeErrorDetails = (
    error: unknown,
    credentials: readonly string[] = [],
): LogDetails => {
    if (error === undefined || error === null) return {};

    const serialized = serializeError(error, 0, credentials);

    return {
        errorType: serialized.name,
        code: serialized.code,
        error: serialized,
    };
};

/**
 * Validates a stored record and reapplies credential redaction before it reaches the viewer.
 *
 * @param value - The parsed JSON record from disk.
 * @param id - The stable ID derived from the stream, file identity and byte offset.
 * @param credentials - Exact credential values to remove from diagnostics on read.
 *
 * @returns A viewer entry for a valid record, or `null` for malformed or foreign records.
 */
export const parseLogEntry = (
    value: unknown,
    id: string,
    credentials: readonly string[] = [],
): ApplicationLogEntry | null => {
    if (!value || typeof value !== "object") return null;

    // Validate the envelope before using the stored event key to select a trusted message
    const record = value as Record<string, unknown>;
    if (
        typeof record.event !== "string" ||
        !Object.hasOwn(LOG_EVENTS, record.event) ||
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
        message: LOG_EVENTS[event],
        details: safeLogDetails(record.details, credentials),
    };
};

/**
 * Preserves error structure and SQLSTATE diagnostics while omitting database values.
 *
 * @param error - The thrown value to turn into a log diagnostic.
 * @param depth - The current depth when serializing an error's causes.
 * @param credentials - Exact configured values to redact as the error is serialized.
 *
 * @returns The redacted error, including permitted driver fields and bounded nested causes.
 */
export const serializeError = (
    error: unknown,
    depth: number = 0,
    credentials: readonly string[] = [],
): SerializedError => {
    if (!error || typeof error !== "object")
        return {
            name: typeof error,
            message: redactText(String(error), LOG_LIMITS.text, credentials),
        };

    // Fall back to the constructor name for errors from drivers that omit the name field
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

    // Database messages and their attached detail can embed application data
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
                  LOG_LIMITS.text,
                  credentials,
              ),
    };

    // Accept both driver field names and serialized names read back from disk
    for (const [key, sourceKey] of Object.entries(ERROR_FIELDS)) {
        if (
            databaseError &&
            (key === "detail" || key === "where" || key === "hint")
        )
            continue;

        const value = field(source, sourceKey, key);
        if (value)
            result[key as keyof typeof ERROR_FIELDS] = redactText(
                value,
                LOG_LIMITS.text,
                credentials,
            );
    }

    // Preserve numeric status codes and sanitize any structured validation issues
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
        // A database stack starts with the original message before its frames
        const stack = databaseError
            ? source.stack
                  .split("\n")
                  .filter((line) => line.trimStart().startsWith("at "))
                  .join("\n")
            : source.stack;
        result.stack = redactErrorText(
            stack,
            result.name,
            LOG_LIMITS.long,
            credentials,
        );
    }

    // Bound nested causes and aggregate errors so logging a failure stays finite
    if (depth < LOG_LIMITS.errorDepth) {
        if (source.cause !== undefined && source.cause !== null)
            result.cause =
                typeof source.cause === "object"
                    ? serializeError(source.cause, depth + 1, credentials)
                    : redactText(
                          String(source.cause),
                          LOG_LIMITS.text,
                          credentials,
                      );

        if (Array.isArray(source.errors) && source.errors.length)
            result.errors = source.errors
                .slice(0, 10)
                .map((item) => serializeError(item, depth + 1, credentials));
    }

    return result;
};

/**
 * Converts arbitrary diagnostic context into bounded, JSON-safe data and masks sensitive fields.
 *
 * @param value - The value to serialize.
 * @param depth - The current traversal depth when recursing through nested context.
 * @param seen - Previously visited references used to avoid circular data.
 * @param credentials - Exact configured values to redact from diagnostic text.
 *
 * @returns The JSON-safe value with markers for data that cannot be included.
 */
export const sanitizeValue = (
    value: unknown,
    depth: number = 0,
    seen: WeakSet<object> = new WeakSet<object>(),
    credentials: readonly string[] = [],
): unknown => {
    if (value === null || value === undefined) return null;

    // Represent values that JSON would discard or reject with descriptive strings
    switch (typeof value) {
        case "string":
            return redactText(value, LOG_LIMITS.text, credentials);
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

    // Keep dates and errors useful while withholding the bytes of binary inputs
    const object = value;
    if (object instanceof Date)
        return Number.isFinite(object.getTime())
            ? object.toISOString()
            : "Invalid Date";
    if (ArrayBuffer.isView(object))
        return `[binary ${object.byteLength} bytes]`;
    if (object instanceof Error)
        return serializeError(object, LOG_LIMITS.errorDepth, credentials);

    // Apply the same recursion and item limits to Maps, Sets and arrays
    if (seen.has(object)) return "[circular]";
    if (depth >= LOG_LIMITS.depth) return "[truncated]";
    seen.add(object);
    if (object instanceof Map || object instanceof Set)
        return sanitizeValue([...object], depth, seen, credentials);
    if (Array.isArray(object)) {
        const items = object
            .slice(0, LOG_LIMITS.items)
            .map((item) => sanitizeValue(item, depth + 1, seen, credentials));
        if (object.length > LOG_LIMITS.items)
            items.push(`[${object.length - LOG_LIMITS.items} more items]`);

        return items;
    }

    // Redact sensitive keys before visiting their values
    const output: Record<string, unknown> = {};
    const entries = Object.entries(object);
    for (const [key, item] of entries.slice(0, LOG_LIMITS.keys))
        output[key] = SENSITIVE_KEY_PATTERN.test(key)
            ? REDACTED
            : sanitizeValue(item, depth + 1, seen, credentials);
    if (entries.length > LOG_LIMITS.keys)
        output["…"] = `${entries.length - LOG_LIMITS.keys} more keys`;

    return output;
};

/**
 * Masks configured credentials and common secret formats before truncating log text.
 *
 * @param value - The text to prepare for logging.
 * @param max - The character threshold at which to add an omission marker.
 * @param credentials - Exact configured values to redact, longest first when they overlap.
 *
 * @returns The diagnostic text with matched credentials replaced by a marker.
 */
export const redactText = (
    value: string,
    max: number = LOG_LIMITS.text,
    credentials: readonly string[] = [],
): string => {
    // Remove exact configured secrets before truncation can expose a partial credential
    let sanitized = value;
    for (const credential of credentials)
        if (credential) sanitized = sanitized.replaceAll(credential, REDACTED);

    // Mask credentials found in common diagnostic formats even when their values are unknown
    return truncate(
        sanitized
            .replace(/(\w+:\/\/)[^/\s:@]+:[^/\s@]+@/g, `$1${REDACTED}@`)
            .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, `$1 ${REDACTED}`)
            .replace(
                /([?&](?:access[-_]?token|api[-_]?key|token|secret|password|signature)=)[^&#\s]+/gi,
                `$1${REDACTED}`,
            )
            .replace(
                /(\b(?:password|passwd|secret|api[-_]?key|(?:access[-_]?)?token)\s*[=:]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&#]+)/gi,
                `$1${REDACTED}`,
            )
            .replace(
                /(https:\/\/(?:[\w-]+\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/)[^/?#\s]+/gi,
                `$1${REDACTED}`,
            )
            .replace(/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, REDACTED),
        max,
    );
};

const boundedText = (
    value: unknown,
    max: number = LOG_LIMITS.text,
    credentials: readonly string[] = [],
): string | undefined =>
    typeof value === "string" && value
        ? redactText(value, max, credentials)
        : undefined;

/**
 * Shrinks oversized details to fit the record's UTF-8 budget.
 *
 * @param details - The mutable, sanitized details created for the record.
 *
 * @returns The bounded details, prioritizing the primary exception over optional context.
 */
const bound = (details: LogDetails): LogDetails => {
    if (size(details) <= LOG_LIMITS.record) return details;

    // A large context must not displace the exception that explains the failure
    if (details.context)
        details.context = { omitted: "context exceeded the record limit" };
    if (size(details) <= LOG_LIMITS.record) return details;

    // Reduce nested error data and stack size before dropping diagnostic fields
    if (details.error) {
        const { cause: _cause, errors: _errors, ...error } = details.error;
        details.error = {
            ...error,
            stack: error.stack && truncate(error.stack, LOG_LIMITS.text),
        };
    }

    if (size(details) > LOG_LIMITS.record && details.error)
        details.error = {
            name: details.error.name,
            message: details.error.message,
            code: details.error.code,
            stack: details.error.stack,
        };
    if (size(details) > LOG_LIMITS.record && details.error)
        delete details.error.stack;

    // Keep the error identity if escaped text still exceeds the byte cap
    if (size(details) > LOG_LIMITS.record)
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
};

const size = (value: unknown): number =>
    encoder.encode(JSON.stringify(value)).byteLength;

/**
 * Normalizes text and numeric diagnostics from driver or serialized field names.
 *
 * @param source - The error record being inspected.
 * @param keys - Candidate source keys in precedence order.
 *
 * @returns The first usable diagnostic as text.
 */
const field = (
    source: Record<string, unknown>,
    ...keys: string[]
): string | undefined => {
    for (const key of keys) {
        const value = source[key];
        if (typeof value === "string" && value) return value;
        if (typeof value === "number" && Number.isFinite(value))
            return String(value);
    }

    return undefined;
};

/**
 * Removes response excerpts from native JSON parse errors before general redaction.
 *
 * @param value - The error message or stack trace.
 * @param name - The reported error class.
 * @param max - The character threshold for the diagnostic text.
 * @param credentials - Exact configured values to redact.
 *
 * @returns The error text with matched secrets and raw response excerpts masked.
 */
const redactErrorText = (
    value: string,
    name: string,
    max: number = LOG_LIMITS.text,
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

const truncate = (value: string, max: number): string =>
    value.length > max
        ? `${value.slice(0, max)}… [${value.length - max} more characters]`
        : value;
