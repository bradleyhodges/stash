import { z } from "zod";

export const PQ_BACKUP_ENCRYPTION = "ml-kem-1024-chacha20-poly1305";

export const backupDigestFields = {
    sha256: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    sha512: z
        .string()
        .regex(/^[a-f0-9]{128}$/)
        .optional(),
};

export const backupProtectionFields = {
    ...backupDigestFields,
    encryption: z.enum(["none", "aes-256-gcm", PQ_BACKUP_ENCRYPTION]),
    recoveryKeyId: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .nullable(),
};

type BackupProtection = z.infer<z.ZodObject<typeof backupProtectionFields>>;

/** Keep legacy metadata readable while rejecting ambiguous digest and cipher combinations. */
export const validBackupProtection = (value: BackupProtection): boolean => {
    if ((value.sha256 === undefined) === (value.sha512 === undefined))
        return false;
    if (value.encryption === "none") return value.recoveryKeyId === null;

    return (
        value.recoveryKeyId !== null &&
        (value.encryption === PQ_BACKUP_ENCRYPTION) ===
            (value.sha512 !== undefined)
    );
};
