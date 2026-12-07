import { proActivationTransportMessage } from "@repo/setup/license";

const SETUP_ERROR_MESSAGES = {
    invalid_input: "Check the setup fields and try again.",
    insecure_setup_transport:
        "Open Stash over HTTPS or on localhost to use encrypted setup.",
    insecure_pro_activation_transport: proActivationTransportMessage,
    credential_recipient_expired:
        "The secure setup request expired. Try again.",
    configured: "This instance is already configured. Sign in to continue.",
    unavailable: "Setup is temporarily unavailable. Please try again shortly.",
    csrf_invalid: "Reload this page before continuing setup.",
    busy: "Another setup request is in progress. Please try again shortly.",
    rate_limited: "Too many setup attempts. Please try again in a minute.",
    redbark_required: "Enter a Redbark API key to continue.",
    redbark_invalid: "The Redbark API key could not be verified.",
    redbark_tls_failed:
        "Stash could not connect securely to Redbark. Check this server's trusted certificates and TLS proxy settings before retrying.",
    redbark_scopes: "The Redbark API key is missing required permissions.",
    redbark_plan: "Your Redbark account needs API access enabled.",
} as const;

/** Static setup failures exclude submitted credentials and database/provider details. */
export class SetupError extends Error {
    constructor(
        readonly code: keyof typeof SETUP_ERROR_MESSAGES,
        readonly status = 400,
    ) {
        super(SETUP_ERROR_MESSAGES[code]);
        this.name = "SetupError";
    }
}
