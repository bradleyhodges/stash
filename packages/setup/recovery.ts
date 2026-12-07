import { z } from "zod";
import { licenseKeySchema } from "./stash-pro/schema";

export { isSecureOrigin as isSecureRecoveryOrigin } from "@repo/shared/secure-origin.ts";

export const MAX_RECOVERY_UPLOAD_BYTES = 16 * 1024 ** 3;

const RECOVERY_TRANSPORT_MESSAGE =
    "Open Stash over HTTPS or on localhost to download a recovery key or restore a backup.";

const ENCRYPTION_KEY_SCHEMA = z.union([
    z.literal(""),
    z.string().regex(/^[a-f0-9]{64}$/i),
]);

const ARCHIVE_SIZE_SCHEMA = z
    .number()
    .int()
    .min(1)
    .max(MAX_RECOVERY_UPLOAD_BYTES);

const TERMINAL_RECOVERY_PHASES: readonly string[] = [
    "completed",
    "failed",
    "cancelled",
];

export { RECOVERY_TRANSPORT_MESSAGE as recoveryTransportMessage };

/** Recovery input is transient; keys must never be persisted by browser state stores. */
export const recoveryInputSchema = z.discriminatedUnion("source", [
    z.strictObject({
        source: z.literal("upload"),
        encryptionKey: ENCRYPTION_KEY_SCHEMA,
        archiveSize: ARCHIVE_SIZE_SCHEMA,
    }),
    z.strictObject({
        source: z.literal("pro"),
        encryptionKey: ENCRYPTION_KEY_SCHEMA,
        productKey: z
            .string()
            .trim()
            .pipe(licenseKeySchema)
            // Normalize accepted keys to the form used by Stash Pro
            .transform((value: string): string =>
                value
                    .replaceAll("-", "")
                    .toUpperCase()
                    .replace(/(.{5})(?=.)/g, "$1-"),
            ),
    }),
]);

export type RecoveryInput = z.infer<typeof recoveryInputSchema>;

export const recoveryErrorCodeSchema = z.enum([
    "invalid_input",
    "insecure_recovery_transport",
    "recovery_recipient_expired",
    "configured",
    "busy",
    "unavailable",
    "invalid_backup",
    "wrong_key",
    "no_backup",
    "pro_unavailable",
    "pro_tls_failed",
    "access_denied",
    "too_large",
    "storage_unavailable",
    "cancelled",
    "recovery_required",
]);

export type RecoveryErrorCode = z.infer<typeof recoveryErrorCodeSchema>;

/** Only allowlisted progress crosses the anonymous operation-access boundary. */
export const recoveryStatusSchema = z.strictObject({
    id: z.uuid(),
    source: z.enum(["upload", "pro"]),
    phase: z.enum([
        "awaiting_upload",
        "receiving",
        "downloading",
        "validating",
        "restoring",
        "cancelling",
        "completed",
        "failed",
        "cancelled",
    ]),
    bytesReceived: z
        .number()
        .int()
        .min(0)
        .max(MAX_RECOVERY_UPLOAD_BYTES)
        .optional(),
    totalBytes: ARCHIVE_SIZE_SCHEMA.optional(),
    errorCode: recoveryErrorCodeSchema.optional(),
});

export type RecoveryStatus = z.infer<typeof recoveryStatusSchema>;

export const recoveryPollSchema = z.strictObject({
    operation: recoveryStatusSchema.nullable(),
});

/**
 * Check whether an anonymous recovery operation requires further polling.
 *
 * @param status - The validated status reported for the operation.
 *
 * @returns True when the operation reached a terminal phase.
 */
export const recoveryFinished = (status: RecoveryStatus): boolean =>
    TERMINAL_RECOVERY_PHASES.includes(status.phase);
