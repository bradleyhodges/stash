import { z } from "zod";

import { licenseKeySchema } from "./stash-pro/schema";

export const MAX_RECOVERY_UPLOAD_BYTES = 16 * 1024 ** 3;
export const recoveryTransportMessage =
    "Open Stash over HTTPS or on localhost to download a recovery key or restore a backup.";

/** Accept HTTPS origins and the loopback names and IPs browsers treat as local. */
export const isSecureRecoveryOrigin = (origin: string): boolean => {
    try {
        const url = new URL(origin);
        if (origin !== url.origin) return false;
        if (url.protocol === "https:") return true;
        if (url.protocol !== "http:") return false;

        const host = url.hostname.replace(/\.$/, "");
        return (
            host === "localhost" ||
            host.endsWith(".localhost") ||
            host === "[::1]" ||
            /^127(?:\.\d{1,3}){3}$/.test(host)
        );
    } catch {
        return false;
    }
};

const encryptionKey = z.union([
    z.literal(""),
    z.string().regex(/^[a-f0-9]{64}$/i),
]);
const archiveSize = z.number().int().min(1).max(MAX_RECOVERY_UPLOAD_BYTES);

/** Recovery input is transient; keys must never be persisted by browser state stores. */
export const recoveryInputSchema = z.discriminatedUnion("source", [
    z.strictObject({ source: z.literal("upload"), encryptionKey, archiveSize }),
    z.strictObject({
        source: z.literal("pro"),
        encryptionKey,
        productKey: z
            .string()
            .trim()
            .pipe(licenseKeySchema)
            .transform((value) =>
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
    totalBytes: archiveSize.optional(),
    errorCode: recoveryErrorCodeSchema.optional(),
});
export type RecoveryStatus = z.infer<typeof recoveryStatusSchema>;
export const recoveryPollSchema = z.strictObject({
    operation: recoveryStatusSchema.nullable(),
});

/** Terminal operations no longer require automatic progress polling. */
export const recoveryFinished = (status: RecoveryStatus): boolean =>
    ["completed", "failed", "cancelled"].includes(status.phase);
