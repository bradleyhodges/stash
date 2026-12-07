import {
    backupProtectionFields,
    validBackupProtection,
} from "@repo/shared/backup-integrity.ts";
import { z } from "zod";

/** Maximum remote archive size in bytes, equivalent to 512 MiB. */
export const MAX_REMOTE_BYTES = 536_870_912;
const MAX_GRANT_URL_LENGTH = 12_000;

const ENVELOPE_VERSION = { apiVersion: z.literal("1") };

const ARCHIVE_METADATA = {
    size: z.number().int().positive().max(MAX_REMOTE_BYTES),
    ...backupProtectionFields,
    archiveFormat: z.literal(1),
    appVersion: z.string().min(1).max(128),
    sourceCommit: z.string().min(1).max(128).nullable(),
    postgresVersion: z.string().min(1).max(128),
};

const RESERVATION_STATUS = z.enum([
    "pending",
    "verifying",
    "complete",
    "failed",
]);

export const remoteId = z.uuid().regex(/^[a-f0-9-]+$/);

export const remoteReserveRequest = z
    .strictObject({
        ...ENVELOPE_VERSION,
        requestId: remoteId,
        ...ARCHIVE_METADATA,
    })
    .refine(validBackupProtection);

export type RemoteReserveRequest = z.infer<typeof remoteReserveRequest>;

export const uploadGrant = z.strictObject({
    url: z.string().min(1).max(MAX_GRANT_URL_LENGTH),
    method: z.literal("PUT"),
    headers: z.strictObject({
        "Content-Type": z.literal("application/octet-stream"),
        "Content-Length": z.string().regex(/^[1-9][0-9]{0,8}$/),
    }),
    expiresAt: z.iso.datetime({ offset: true }),
});

export const remoteReservation = z
    .strictObject({
        ...ENVELOPE_VERSION,
        backupId: remoteId,
        status: RESERVATION_STATUS,
        upload: uploadGrant.nullable(),
    })
    .refine(
        (reservation) =>
            (reservation.status === "pending") ===
            (reservation.upload !== null),
    );

export const remoteStatus = z
    .strictObject({
        ...ENVELOPE_VERSION,
        backupId: remoteId,
        status: RESERVATION_STATUS,
        completedAt: z.iso.datetime({ offset: true }).nullable(),
        failure: z
            .enum(["verification_failed", "license_revoked", "upload_expired"])
            .nullable(),
    })
    .refine(
        (receipt) =>
            (receipt.status === "complete") ===
                (receipt.completedAt !== null) &&
            (receipt.status === "failed") === (receipt.failure !== null),
    );

export type RemoteStatus = z.infer<typeof remoteStatus>;

export const remoteBackup = z
    .strictObject({
        backupId: remoteId,
        ...ARCHIVE_METADATA,
        completedAt: z.iso.datetime({ offset: true }),
    })
    .refine(validBackupProtection);

export type RemoteBackup = z.infer<typeof remoteBackup>;

export const remoteCurrent = z.strictObject({
    ...ENVELOPE_VERSION,
    backup: remoteBackup.nullable(),
});

export const downloadGrant = z.strictObject({
    ...ENVELOPE_VERSION,
    backupId: remoteId,
    url: z.string().min(1).max(MAX_GRANT_URL_LENGTH),
    expiresAt: z.iso.datetime({ offset: true }),
});
