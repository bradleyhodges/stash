/** Preserve access failures even when a proxy returns a non-JSON response. */
export class SettingsRequestError extends Error {
    constructor(
        message: string,
        readonly status: number,
    ) {
        super(message);
        this.name = "SettingsRequestError";
    }
}

export function settingsAccessDenied(error: unknown) {
    return (
        error instanceof SettingsRequestError &&
        (error.status === 401 || error.status === 403)
    );
}

/** Settings drafts may survive transient failures, but never a revoked session or role. */
export async function settingsResponse<T>(
    response: Response,
    fallback: string,
): Promise<T> {
    const data: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
        const message =
            data &&
            typeof data === "object" &&
            "error" in data &&
            typeof data.error === "string"
                ? data.error
                : fallback;
        throw new SettingsRequestError(message, response.status);
    }
    if (data === undefined)
        throw new SettingsRequestError(fallback, response.status);
    return data as T;
}
