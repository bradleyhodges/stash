import {
    backupProtectionFields,
    validBackupProtection,
} from "@repo/shared/backup-integrity.ts";
import { z } from "zod";
import { safeServiceCode } from "./errors";

const DATE_SCHEMA = z.iso.datetime({ offset: true });
const DIGEST_SCHEMA = z.string().regex(/^[a-f0-9]{64}$/);
const MAX_BACKUP_RECORDS = 1_000;
const VISIBLE_BACKUP_RECORDS = 5;

export const backupSettingsSchema = z.object({
    version: z.literal(1),
    revision: z.number().int().positive(),
    encryption: z.boolean(),
    remote: z.boolean(),
});

const BACKUP_SETTINGS_VIEW_SCHEMA = backupSettingsSchema.extend({
    environmentKeys: z.array(z.enum(["encryption", "remote"])),
    recoveryKeyId: DIGEST_SCHEMA.nullable(),
    recoveryKeyUnavailable: z.boolean().default(false),
});

export const backupRecordSchema = z
    .object({
        version: z.literal(1),
        id: z
            .string()
            .regex(
                /^\d{13}-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
            ),
        createdAt: DATE_SCHEMA,
        sequence: z.number().int().positive(),
        size: z.number().int().positive(),
        ...backupProtectionFields,
        appVersion: z.string(),
        sourceCommit: z.string().nullable(),
        postgresVersion: z.string(),
    })
    .refine(validBackupProtection);

export const backupsSchema = z.object({
    settings: BACKUP_SETTINGS_VIEW_SCHEMA,
    backups: z
        .array(backupRecordSchema)
        .max(MAX_BACKUP_RECORDS)
        .transform((records) => records.slice(0, VISIBLE_BACKUP_RECORDS)),
});

export const proStatusSchema = z.object({
    state: z.enum(["unconfigured", "pending", "active", "issue"]),
    instanceId: z.string().nullable(),
    features: z.array(
        z.enum(["market_data", "remote_backups", "uptime_monitoring"]),
    ),
    subscriptionStatus: z.enum(["active", "trialing"]).nullable(),
    lastConfirmedAt: DATE_SCHEMA.nullable(),
    lastCheckedAt: DATE_SCHEMA.nullable(),
    retryAt: DATE_SCHEMA.nullable(),
    issue: z
        .object({
            code: z.string().transform(safeServiceCode),
            retryable: z.boolean(),
            since: DATE_SCHEMA,
        })
        .nullable(),
});

export type BackupsState = z.infer<typeof backupsSchema>;
export type BackupSettingsView = BackupsState["settings"];
export type BackupRecord = z.infer<typeof backupRecordSchema>;
export type BackupChanges = Partial<
    Pick<BackupSettingsView, "encryption" | "remote">
>;
export type ProStatus = z.infer<typeof proStatusSchema>;

export const instanceEntitlementsSchema = z.object({
    confirmed: z.boolean(),
    features: proStatusSchema.shape.features,
});

export type InstanceEntitlements = z.infer<typeof instanceEntitlementsSchema>;

/** Keep the shared UI cache free from administrator identity and diagnostic fields. */
export const confirmedEntitlements = (
    status: ProStatus,
): InstanceEntitlements => ({
    confirmed: status.instanceId !== null,
    features: [...status.features],
});
