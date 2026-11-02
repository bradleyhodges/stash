const codes = {
    ECONNREFUSED: "connectivity",
    ECONNRESET: "connectivity",
    ETIMEDOUT: "connectivity",
    ENOTFOUND: "connectivity",
    EAI_AGAIN: "connectivity",
    "08001": "connectivity",
    "08006": "connectivity",
    "57P01": "connectivity",
    "57P02": "connectivity",
    "57P03": "connectivity",
    "42501": "permission_denied",
    "28P01": "authentication_failed",
    "28000": "authentication_failed",
    "42P01": "schema_missing",
    "3D000": "database_missing",
    "55P03": "lock_timeout",
    "57014": "query_cancelled",
    "53300": "database_capacity",
    ERR_MODULE_NOT_FOUND: "dependency_missing",
    MODULE_NOT_FOUND: "dependency_missing",
    ERR_PACKAGE_PATH_NOT_EXPORTED: "dependency_missing",
    CORE_DATABASE_BUSY: "admission_busy",
} as const;

type DiagnosticCategory =
    | (typeof codes)[keyof typeof codes]
    | "checksum_mismatch"
    | "encryption_key_missing"
    | "credential_authentication_failed"
    | "schema_incomplete"
    | "database_configuration_invalid"
    | "dependency_failure";
export interface SafeDiagnostic {
    category: DiagnosticCategory;
    code?: keyof typeof codes;
}

/** Only known codes and fixed categories cross the logging boundary, never arbitrary error text. */
export function safeDiagnostic(error: unknown): SafeDiagnostic {
    if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        typeof error.code === "string" &&
        Object.hasOwn(codes, error.code)
    ) {
        const code = error.code as keyof typeof codes;

        return { category: codes[code], code };
    }
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("Migration checksum changed:"))
        return { category: "checksum_mismatch" };
    if (
        [
            "Credential migration requires STASH_ENCRYPTION_KEY",
            "Legacy credentials require STASH_INTEGRATION_ENCRYPTION_KEY",
        ].includes(message)
    )
        return { category: "encryption_key_missing" };
    if (
        [
            "Legacy credential failed authentication",
            "Migrated credential failed authentication",
        ].includes(message)
    )
        return { category: "credential_authentication_failed" };
    if (
        message ===
        "The stash schema is incomplete; restore it before migrating"
    )
        return { category: "schema_incomplete" };
    if (
        [
            "Configure DATABASE_URL or STASH_DATABASE_URL_FILE",
            "The database connection file could not be read",
            "DATABASE_URL must be a PostgreSQL URL",
        ].includes(message)
    )
        return { category: "database_configuration_invalid" };

    return { category: "dependency_failure" };
}

/** Local admission limits are request pressure, not evidence of a PostgreSQL outage. */
export class DatabaseBusyError extends Error {
    readonly code = "CORE_DATABASE_BUSY";
    constructor() {
        super("Database request capacity reached");
    }
}
