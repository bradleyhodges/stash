import {
    backupProtectionFields,
    type recoveryKeyFile,
    validBackupProtection,
} from "@repo/shared/backup-integrity.ts";
import { z } from "zod";

export const MAX_BACKUP_ARCHIVE_ENTRY_BYTES = 64 * 1024 ** 3;

export const backupId = z
    .string()
    .regex(
        /^\d{13}-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );

export const instanceSecretsSchema = z.strictObject({
    version: z.literal(1),
    encryptionKey: z.string().regex(/^[a-f0-9]{64}$/i),
});

export type InstanceSecrets = z.infer<typeof instanceSecretsSchema>;

export const settingsSchema = z.strictObject({
    version: z.literal(1),
    revision: z.number().int().positive(),
    encryption: z.boolean(),
    remote: z.boolean(),
});

export const settingsPatchSchema = settingsSchema
    .pick({ encryption: true, remote: true })
    .partial();

export type BackupSettings = z.infer<typeof settingsSchema>;
export type RecoveryKey = z.infer<typeof recoveryKeyFile>;

export const backupSchema = z
    .strictObject({
        version: z.literal(1),
        id: backupId,
        createdAt: z.iso.datetime(),
        sequence: z.number().int().positive(),
        size: z.number().int().positive(),
        ...backupProtectionFields,
        appVersion: z.string().min(1).max(128),
        sourceCommit: z.string().nullable(),
        postgresVersion: z.string().min(1).max(128),
    })
    .refine(validBackupProtection);

export type BackupRecord = z.infer<typeof backupSchema>;
export type BackupChecksum = Pick<BackupRecord, "size" | "sha256" | "sha512">;
export type BackupIntegrity = BackupChecksum & Pick<BackupRecord, "encryption">;

export interface BackupResult {
    backup: BackupRecord;
    remote: "not_requested" | "uploaded" | "failed";
    warnings: readonly (
        | "retention_failed"
        | "remote_failed"
        | "remote_encryption_required"
        | "remote_archive_too_large"
        | "pro_tls_failed"
    )[];
}
