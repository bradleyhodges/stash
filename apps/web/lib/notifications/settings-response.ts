type SettingsErrorCode = "csrf_invalid" | "recovery_key_unavailable";

/** Preserve access failures even when a proxy returns a non-JSON response. */
export class SettingsRequestError extends Error {
    constructor(
        message: string,
        readonly status: number,
        readonly code?: SettingsErrorCode,
    ) {
        super(message);
        this.name = "SettingsRequestError";
    }
}

/** Identifies revoked access that requires clearing the settings view and its saved draft. */
export const settingsAccessDenied = (error: unknown): boolean => {
    return (
        error instanceof SettingsRequestError &&
        (error.status === 401 ||
            (error.status === 403 && error.code !== "csrf_invalid"))
    );
};

/**
 * Decodes a settings response while preserving status and recognised recovery codes.
 *
 * @param response - The response from an instance settings endpoint.
 * @param fallback - The message to use when the endpoint supplies no readable error.
 *
 * @returns The successful payload using the caller's endpoint contract.
 *
 * @throws {SettingsRequestError} If the endpoint reports failure or its body is unreadable.
 */
export const settingsResponse = async <T>(
    response: Response,
    fallback: string,
): Promise<T> => {
    // Keep the HTTP status when a proxy replaces the JSON body with its own error page
    const data: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
        const message =
            data &&
            typeof data === "object" &&
            "error" in data &&
            typeof data.error === "string"
                ? data.error
                : fallback;
        const code =
            data &&
            typeof data === "object" &&
            "code" in data &&
            (data.code === "csrf_invalid" ||
                data.code === "recovery_key_unavailable")
                ? data.code
                : undefined;
        throw new SettingsRequestError(message, response.status, code);
    }

    if (data === undefined)
        throw new SettingsRequestError(fallback, response.status);

    return data as T;
};
