import { Badge } from "@repo/design-system/components/badge";
import { Timestamp } from "@repo/design-system/components/time";
import { PQ_BACKUP_ENCRYPTION } from "@repo/shared/backup-integrity.ts";

import type { BackupRecord } from "@/lib/instance-services/contracts";

import { ConfigSubsectionHeader } from "../config-section";

function size(bytes: number) {
    if (bytes < 1024) return `${bytes} bytes`;
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;

    return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
export function BackupArchives({ records }: { records: BackupRecord[] }) {
    return (
        <>
            <ConfigSubsectionHeader title="Local backups" />
            <p className="mb-4 text-sm text-kumo-subtle">
                The latest five completed archives are kept locally. Run history
                records upload and retention problems separately.
            </p>
            {records.length ? (
                <ol className="divide-y divide-kumo-line rounded-lg border border-kumo-line">
                    {records.map((record) => (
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
                                    {size(record.size)} · Stash{" "}
                                    {record.appVersion}
                                </p>
                                <Badge
                                    variant={
                                        record.encryption === "none"
                                            ? "destructive"
                                            : "secondary"
                                    }
                                >
                                    {record.encryption === "none"
                                        ? "Not encrypted"
                                        : record.encryption ===
                                            PQ_BACKUP_ENCRYPTION
                                          ? "Post-quantum encrypted"
                                          : "Encrypted"}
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
}
