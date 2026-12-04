import {
    backupProtectionFields,
    recoveryKeyMetadata,
    validBackupProtection,
} from "@repo/shared/backup-integrity.ts";
import { z } from "zod";

import { safeServiceCode } from "./errors";

const date = z.iso.datetime({ offset: true });
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const recoveryKeyMetadataSchema = recoveryKeyMetadata;
export const backupSettingsSchema = z.object({
    version: z.literal(1),
    revision: z.number().int().positive(),
    encryption: z.boolean(),
    remote: z.boolean(),
});
const settingsView = backupSettingsSchema.extend({
    environmentKeys: z.array(z.enum(["encryption", "remote"])),
    recoveryKeyId: digest.nullable(),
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
        createdAt: date,
        sequence: z.number().int().positive(),
        size: z.number().int().positive(),
        ...backupProtectionFields,
        appVersion: z.string(),
        sourceCommit: z.string().nullable(),
        postgresVersion: z.string(),
    })
    .refine(validBackupProtection);
export const backupsSchema = z.object({
    settings: settingsView,
    backups: z
        .array(backupRecordSchema)
        .max(1000)
        .transform((records) => records.slice(0, 5)),
});
export const proStatusSchema = z.object({
    state: z.enum(["unconfigured", "pending", "active", "issue"]),
    instanceId: z.string().nullable(),
    features: z.array(
        z.enum(["market_data", "remote_backups", "uptime_monitoring"]),
    ),
    subscriptionStatus: z.enum(["active", "trialing"]).nullable(),
    lastConfirmedAt: date.nullable(),
    lastCheckedAt: date.nullable(),
    retryAt: date.nullable(),
    issue: z
        .object({
            code: z.string().transform(safeServiceCode),
            retryable: z.boolean(),
            since: date,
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
