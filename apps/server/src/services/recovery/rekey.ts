import { createEncryption } from "@repo/crypto/encryption";
import { secretConfigKeys } from "@repo/database/instance-config/schema";
import { createCredentialRekeyer } from "@repo/database/recovery/credentials";
import type { RecoveryDataRow } from "./reconstruct.js";

const ROW_CREDENTIAL_FIELDS = {
    user_preferences: { column: "stripe_api_key", kind: "stripe" },
    notification_preference: { column: "discord_webhook", kind: "discord" },
    push_subscription: { column: "subscription", kind: "push" },
} as const;

type CredentialTransform = (
    table: string,
    row: RecoveryDataRow,
    signal: AbortSignal,
) => Promise<RecoveryDataRow>;

/**
 * Rekey only known credential columns while authenticating each source envelope.
 *
 * @param sourceKey - The instance encryption key captured in the archive.
 * @param destinationKey - The key used by the destination instance.
 *
 * @returns A row transform that retains credential ownership and leaves other fields intact.
 */
export const recoveryCredentialTransform = (
    sourceKey: string,
    destinationKey: string,
): CredentialTransform => {
    const rekey = createCredentialRekeyer(
        createEncryption(sourceKey),
        createEncryption(destinationKey),
    );

    return async (
        table: string,
        row: RecoveryDataRow,
        signal: AbortSignal,
    ): Promise<RecoveryDataRow> => {
        signal.throwIfAborted();
        const next = { ...row };

        // Rekey instance-wide secrets with their known configuration field identity
        if (table === "instance_config") {
            for (const key of secretConfigKeys)
                if (key in next)
                    next[key] = rekey(next[key], {
                        kind: "instance-config",
                        key,
                    });
        }

        // User credentials must stay bound to the original row owner
        if (table in ROW_CREDENTIAL_FIELDS) {
            const entry =
                ROW_CREDENTIAL_FIELDS[
                    table as keyof typeof ROW_CREDENTIAL_FIELDS
                ];
            if (entry.column in next) {
                if (!row.user)
                    throw new Error("Recovery credential owner is missing");
                next[entry.column] = rekey(next[entry.column], {
                    kind: entry.kind,
                    user: row.user,
                });
            }
        }

        return next;
    };
};
