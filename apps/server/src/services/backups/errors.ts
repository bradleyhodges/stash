import { recoveryTransportMessage } from "@repo/setup/recovery";

const PUBLIC_FAILURES = {
    insecure_recovery_transport: {
        status: 400,
        message: recoveryTransportMessage,
    },
    settings_conflict: {
        status: 409,
        message: "Backup settings have changed. Refresh and try again.",
    },
    environment_managed: {
        status: 409,
        message: "This backup setting is managed by the environment.",
    },
    remote_encryption_required: {
        status: 422,
        message: "Enable encryption to use Stash Pro remote backups.",
    },
    recovery_key_required: {
        status: 409,
        message:
            "Generate and download a recovery key before creating encrypted backups.",
    },
    recovery_key_unavailable: {
        status: 503,
        message: "The saved backup recovery key could not be read.",
    },
    not_found: { status: 404, message: "This backup is no longer available." },
} as const;

/** Fixed public messages; filesystem paths and cryptographic errors never cross the API. */
export class BackupError extends Error {
    readonly status: number;

    constructor(readonly code: keyof typeof PUBLIC_FAILURES) {
        super(PUBLIC_FAILURES[code].message);
        this.name = "BackupError";
        this.status = PUBLIC_FAILURES[code].status;
    }
}
