import { proActivationTransportMessage } from "@repo/setup/license";
import { recoveryTransportMessage } from "@repo/setup/recovery";
import { SettingsRequestError } from "../notifications/settings-response";

const SERVICE_MESSAGES = new Map([
    [
        "csrf_invalid",
        "Your security token expired. Reload this page before trying again.",
    ],
    [
        "settings_conflict",
        "Backup settings have changed. Load the latest version and review your draft.",
    ],
    [
        "environment_managed",
        "This setting is managed by the server environment. Reload the latest settings.",
    ],
    [
        "remote_encryption_required",
        "Enable encryption to use Stash Pro remote backups.",
    ],
    [
        "recovery_key_required",
        "Download the recovery key before creating an encrypted backup or enabling its schedule.",
    ],
    [
        "recovery_key_unavailable",
        "The saved recovery key could not be read. Refresh backups to check its status.",
    ],
    [
        "not_found",
        "This backup or service is no longer available. Refresh and try again.",
    ],
    ["invalid_request", "Check the product key and try again."],
    ["insecure_pro_activation_transport", proActivationTransportMessage],
    [
        "credential_recipient_expired",
        "The secure activation request expired. Try again.",
    ],
    ["insecure_recovery_transport", recoveryTransportMessage],
    ["invalid_credentials", "The saved Pro identity could not be verified."],
    [
        "invalid_license",
        "The product key or subscription could not be verified.",
    ],
    ["license_revoked", "The Pro license needs attention."],
    ["activation_conflict", "This key or subscription is already activated."],
    [
        "activation_pending",
        "A different activation is pending. Review the replacement option below.",
    ],
    [
        "rate_limited",
        "The service is limiting requests. Wait before trying again.",
    ],
    [
        "retry_deferred",
        "The service has scheduled a retry. Wait before trying again.",
    ],
    [
        "request_timeout",
        "The request timed out. Its outcome may not yet be confirmed.",
    ],
    ["service_unavailable", "The service is temporarily unavailable."],
    [
        "pro_tls_failed",
        "Stash could not connect securely to Pro. Check this server's trusted certificates and TLS proxy settings.",
    ],
    [
        "service_unconfigured",
        "The Pro service is not configured on this server.",
    ],
    [
        "invalid_response",
        "The server returned an unexpected response. Refresh before trying again.",
    ],
    [
        "storage_unavailable",
        "Saved service settings could not be accessed safely.",
    ],
    ["busy", "Another operation is in progress. Try again shortly."],
    ["cancelled", "The operation was cancelled."],
    ["not_activated", "Activate Stash Pro to use this feature."],
    [
        "download_failed",
        "The recovery key could not be downloaded. Try downloading it again before creating an encrypted backup.",
    ],
]);

export const safeServiceCode = (code: unknown): string =>
    typeof code === "string" && SERVICE_MESSAGES.has(code) ? code : "unknown";

/** Only fixed messages and allowlisted codes reach React state. */
export class ServiceRequestError extends SettingsRequestError {
    readonly serviceCode: string;
    constructor(status: number, code: unknown) {
        const safeCode = safeServiceCode(code);
        super(
            SERVICE_MESSAGES.get(safeCode) ??
                "The operation could not be completed.",
            status,
            safeCode === "csrf_invalid" ? "csrf_invalid" : undefined,
        );
        this.serviceCode = safeCode;
    }
}

/** Resolves a safe message for the service UI without displaying server error text. */
export const serviceMessage = (error: unknown, fallback: string): string => {
    if (error instanceof ServiceRequestError && error.serviceCode !== "unknown")
        return error.message;
    if (error instanceof SettingsRequestError && error.status === 429)
        return "Too many settings changes. Try again shortly.";

    return fallback;
};

export const issueMessage = (code: string): string =>
    SERVICE_MESSAGES.get(code) ?? "The Pro service needs attention.";

/**
 * Keeps the response status and passes only an allowlisted service code to the caller.
 *
 * @param response - The failed core response, which may have a proxy-generated body.
 *
 * @throws {ServiceRequestError} For every failed response passed to this helper.
 */
export const serviceError = async (response: Response): Promise<never> => {
    const data: unknown = await response.json().catch(() => null);
    const code =
        data && typeof data === "object" && "code" in data
            ? data.code
            : undefined;
    throw new ServiceRequestError(response.status, code);
};
