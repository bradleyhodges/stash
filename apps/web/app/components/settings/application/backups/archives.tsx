import { Badge } from "@repo/design-system/components/badge";
import { Timestamp } from "@repo/design-system/components/time";
import { PQ_BACKUP_ENCRYPTION } from "@repo/shared/backup-integrity.ts";
import type { ReactElement } from "react";
import type { BackupRecord } from "@/lib/instance-services/contracts";
import { ConfigSubsectionHeader } from "../config-section";

const BACKUP_ENCRYPTION_LABELS: Record<BackupRecord["encryption"], string> = {
    none: "Not encrypted",
    "aes-256-gcm": "Encrypted",
    [PQ_BACKUP_ENCRYPTION]: "Post-quantum encrypted",
};

type BackupArchivesProps = {
    records: BackupRecord[];
};

export const BackupArchives = ({
    records,
}: BackupArchivesProps): ReactElement => {
    return (
        <>
            <ConfigSubsectionHeader title="Local backups" />

            <p className="mb-4 text-sm text-kumo-subtle">
                The latest five completed archives are kept locally. Run history
                records upload and retention problems separately.
            </p>

            {records.length > 0 ? (
                <ol className="divide-y divide-kumo-line rounded-lg border border-kumo-line">
                    {records.map((record: BackupRecord) => (
                        <li
                            key={record.id}
                            className="flex flex-wrap items-center justify-between gap-3 p-4"
                        >
                            <div className="space-y-1">
                                <p className="text-sm font-medium">
                                    <Timestamp
                                        value={record.createdAt}
                                        preset="dateTime"
                                    />
                                </p>

                                <p className="text-xs text-kumo-subtle">
                                    {formatArchiveSize(record.size)} · Stash{" "}
                                    {record.appVersion}
                                </p>

                                <Badge
                                    variant={
                                        record.encryption === "none"
                                            ? "destructive"
                                            : "secondary"
                                    }
                                >
                                    {
                                        BACKUP_ENCRYPTION_LABELS[
                                            record.encryption
                                        ]
                                    }
                                </Badge>
                            </div>

                            <a
                                href={`/_core/admin/backups/${encodeURIComponent(record.id)}/download`}
                                download
                                className="text-sm font-medium text-primary underline underline-offset-4"
                            >
                                Download backup
                                <span className="sr-only">
                                    {" "}
                                    from {record.createdAt}
                                </span>
                            </a>
                        </li>
                    ))}
                </ol>
            ) : (
                <p className="py-6 text-sm text-kumo-subtle">
                    No local backups yet.
                </p>
            )}
        </>
    );
};

/**
 * Formats archive sizes in 1024-based units using the backup list's KB, MB and GB labels.
 *
 * @param bytes - The size of the archive in bytes.
 *
 * @returns The size with its unit label.
 */
const formatArchiveSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} bytes`;
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;

    return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
};
