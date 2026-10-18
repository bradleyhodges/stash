export const logEvents = {
    "application.started": "Application server started",
    "request.failed": "A server request failed",
    "wealth.failed": "A financial data operation failed",
    "settings.updated": "Application settings updated",
    "settings.failed": "A settings operation failed",
    "logs.unavailable": "Application log storage is unavailable",
} as const;

export type LogEvent = keyof typeof logEvents;
export type LogLevel = "error" | "warn" | "info" | "debug";
export interface LogDetails {
    operation?: string;
    code?: string;
    errorType?: string;
    method?: string;
    status?: number;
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

const operations = new Set([
    "resolve_user",
    "read",
    "command",
    "validate_response",
    "notifications",
    "settings",
    "role",
    "generate_push_keys",
    "profile",
    "preferences",
    "subscribe",
    "unsubscribe",
    "test",
    "request",
    "startup",
    "payees",
    "metal_prices",
    "loan_options",
    "liability_performance",
    "asset_options",
    "budget_plan",
    "budget_allocation",
    "budget_matching",
    "transactions_request",
    "transactions_export",
    "transactions_update",
    "transactions_connections",
    "transactions_accounts",
    "transactions_rules",
    "transactions_annotations",
    "transactions_merchants",
    "transactions_recurring",
    "transactions_lookup_bounds",
    "property_cover_request",
    "property_cover_cleanup",
    "stripe_request",
    "income_request",
    "income_state_response",
    "income_state",
    "income_receipts",
    "income_command",
    "income_receipt_response",
    "cash_flow_request",
    "rental_payment_status",
]);
const errorTypes = new Set([
    "Error",
    "TypeError",
    "RangeError",
    "SyntaxError",
    "AbortError",
    "TimeoutError",
]);
const errorCodes = new Set([
    "ENOENT",
    "EACCES",
    "EPERM",
    "ENOSPC",
    "EROFS",
    "EMFILE",
    "EIO",
    "ECONNREFUSED",
    "ECONNRESET",
    "ETIMEDOUT",
    "ENOTFOUND",
    "unknown",
    "reference_too_long",
]);
const methods = new Set([
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "HEAD",
    "OPTIONS",
]);

/** Only operational fields cross into the application-wide administrator log. */
export function safeLogDetails(input: unknown): LogDetails {
    if (!input || typeof input !== "object") return {};
    const source = input as Record<string, unknown>;
    const details: LogDetails = {};
    if (
        typeof source.operation === "string" &&
        operations.has(source.operation)
    )
        details.operation = source.operation;
    if (
        typeof source.code === "string" &&
        (errorCodes.has(source.code) ||
            /^[0-9]{2}[0-9A-Z]{3}$/.test(source.code))
    )
        details.code = source.code;
    if (
        typeof source.errorType === "string" &&
        errorTypes.has(source.errorType)
    )
        details.errorType = source.errorType;
    if (typeof source.method === "string" && methods.has(source.method))
        details.method = source.method;
    if (
        typeof source.status === "number" &&
        Number.isInteger(source.status) &&
        source.status >= 100 &&
        source.status <= 599
    )
        details.status = source.status;
    return details;
}

/** Error text and stacks can contain SQL, credentials or financial values. */
export function safeErrorDetails(error: unknown): LogDetails {
    if (!error || typeof error !== "object") return {};
    return safeLogDetails({
        errorType: "name" in error ? error.name : undefined,
        code: "code" in error ? error.code : undefined,
    });
}

export function parseLogEntry(
    value: unknown,
    id: string,
): ApplicationLogEntry | null {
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
        details: safeLogDetails(record.details),
    };
}
