import { z } from "zod";

import { hexSecret } from "./contracts.js";

export const MAX_REMOTE_BYTES = 536870912;
export const remoteId = z.uuid().regex(/^[a-f0-9-]+$/);
const version = { apiVersion: z.literal("1") };
const metadata = {
    size: z.number().int().positive().max(MAX_REMOTE_BYTES),
    sha256: hexSecret,
    encryption: z.enum(["none", "aes-256-gcm"]),
    recoveryKeyId: hexSecret.nullable(),
    archiveFormat: z.literal(1),
    appVersion: z.string().min(1).max(128),
    sourceCommit: z.string().min(1).max(128).nullable(),
    postgresVersion: z.string().min(1).max(128),
};
export const remoteReserveRequest = z
    .strictObject({ ...version, requestId: remoteId, ...metadata })
    .refine((x) => (x.encryption === "none") === (x.recoveryKeyId === null));
export type RemoteReserveRequest = z.infer<typeof remoteReserveRequest>;
export const uploadGrant = z.strictObject({
    url: z.string().min(1).max(12000),
    method: z.literal("PUT"),
    headers: z.strictObject({
        "Content-Type": z.literal("application/octet-stream"),
        "Content-Length": z.string().regex(/^[1-9][0-9]{0,8}$/),
    }),
    expiresAt: z.iso.datetime({ offset: true }),
});
const status = z.enum(["pending", "verifying", "complete", "failed"]);
export const remoteReservation = z
    .strictObject({
        ...version,
        backupId: remoteId,
        status,
        upload: uploadGrant.nullable(),
    })
    .refine((x) => (x.status === "pending") === (x.upload !== null));
export const remoteStatus = z
    .strictObject({
        ...version,
        backupId: remoteId,
        status,
        completedAt: z.iso.datetime({ offset: true }).nullable(),
        failure: z
            .enum(["verification_failed", "license_revoked", "upload_expired"])
            .nullable(),
    })
    .refine(
        (x) =>
            (x.status === "complete") === (x.completedAt !== null) &&
            (x.status === "failed") === (x.failure !== null),
    );
export type RemoteStatus = z.infer<typeof remoteStatus>;
export const remoteBackup = z
    .strictObject({
        backupId: remoteId,
        ...metadata,
        completedAt: z.iso.datetime({ offset: true }),
    })
    .refine((x) => (x.encryption === "none") === (x.recoveryKeyId === null));
export type RemoteBackup = z.infer<typeof remoteBackup>;
export const remoteCurrent = z.strictObject({
    ...version,
    backup: remoteBackup.nullable(),
});
export const downloadGrant = z.strictObject({
    ...version,
    backupId: remoteId,
    url: z.string().min(1).max(12000),
    expiresAt: z.iso.datetime({ offset: true }),
});
