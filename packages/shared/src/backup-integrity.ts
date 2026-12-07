import { z } from "zod";

export const PQ_BACKUP_ENCRYPTION = "ml-kem-1024-chacha20-poly1305";

const backupKeyHexSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const recoveryKeyMetadata = z.object({
    version: z.literal([1, 2]),
    id: backupKeyHexSchema,
});

export const recoveryKeyFile = z.strictObject({
    ...recoveryKeyMetadata.shape,
    key: backupKeyHexSchema,
    createdAt: z.iso.datetime(),
});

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
    recoveryKeyId: backupKeyHexSchema.nullable(),
};

type BackupProtection = z.infer<z.ZodObject<typeof backupProtectionFields>>;

/**
 * Checks whether the digest, encryption scheme and recovery-key reference agree.
 *
 * @param value - Validated backup protection metadata, including legacy backups.
 *
 * @returns Whether the metadata identifies one supported combination without ambiguity.
 */
export const validBackupProtection = (value: BackupProtection): boolean => {
    // Each manifest identifies exactly one digest algorithm
    if ((value.sha256 === undefined) === (value.sha512 === undefined))
        return false;
    if (value.encryption === "none") return value.recoveryKeyId === null;

    // Encrypted backups require a recovery key and a digest consistent with the cipher
    return (
        value.recoveryKeyId !== null &&
        (value.encryption === PQ_BACKUP_ENCRYPTION) ===
            (value.sha512 !== undefined)
    );
};
