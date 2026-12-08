import dayjs from "@repo/dayjs";
import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/button";
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemMedia,
    ItemTitle,
} from "@repo/design-system/components/item";
import { Timestamp } from "@repo/design-system/components/time";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import { PQ_BACKUP_ENCRYPTION } from "@repo/shared/backup-integrity.ts";
import { IconDownload, IconShield } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactElement } from "react";
import type { BackupRecord } from "@/lib/instance-services/contracts";
import { ConfigSubsectionHeader } from "../config-section";

const BACKUP_ENCRYPTION_LABELS: Record<BackupRecord["encryption"], string> = {
    none: "Not encrypted",
    "aes-256-gcm": "Encrypted",
    [PQ_BACKUP_ENCRYPTION]: "Encrypted (PQE)",
};

type BackupArchivesProps = {
    records: BackupRecord[];
};

export const BackupArchives = ({
    records,
}: BackupArchivesProps): ReactElement => (
    <>
        <ConfigSubsectionHeader title="Local backups" />

        <p className="mb-4 text-sm text-kumo-subtle">
            The latest five completed archives are kept locally. Run history
            records upload and retention problems separately.
        </p>

        {records.length > 0 ? (
            <ItemGroup aria-label="Attachments" className="mx-auto w-full">
                {records.map((record: BackupRecord) => {
                    const fileName = dayjs(record.createdAt).format(
                        "DD/MM/YYYY HH:mm",
                    );

                    return (
                        <Item
                            role="listitem"
                            variant="outline"
                            size="sm"
                            key={record.id}
                        >
                            <ItemMedia>
                                <span
                                    role="img"
                                    aria-label="TS file"
                                    data-slot="file-type"
                                    data-type="ts"
                                    data-category="code"
                                    data-variant="outline"
                                    data-size="default"
                                    className="@container relative inline-block size-(--file-type-size) shrink-0 align-middle leading-none text-blue-600 select-none [--file-type-foreground:white] [--file-type-size:--spacing(10)]"
                                >
                                    <svg
                                        data-slot="file-type-icon"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                        focusable="false"
                                        className="style-vega:[--file-type-round:inline] style-nova:[--file-type-round:inline] style-maia:[--file-type-round:inline] style-lyra:[--file-type-round:none] style-mira:[--file-type-round:inline] style-luma:[--file-type-round:inline] style-rhea:[--file-type-round:inline] style-sera:[--file-type-round:none] style-vega:[--file-type-square:none] style-nova:[--file-type-square:none] style-maia:[--file-type-square:none] style-lyra:[--file-type-square:inline] style-mira:[--file-type-square:none] style-luma:[--file-type-square:none] style-rhea:[--file-type-square:none] style-sera:[--file-type-square:inline] absolute inset-0 size-full overflow-visible [stroke-width:var(--file-type-stroke,max(1px,2.5cqw))] [--file-type-outline:var(--file-type-border,color-mix(in_oklab,var(--muted-foreground)_40%,transparent))] @max-[21px]:[--file-type-outline:var(--file-type-border,color-mix(in_oklab,var(--muted-foreground)_65%,transparent))]"
                                    >
                                        <path
                                            vectorEffect="non-scaling-stroke"
                                            d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7.586a2 2 0 0 1 1.414.586l4.414 4.414A2 2 0 0 1 20 8.414V20a2 2 0 0 1-2 2Z"
                                            className="[display:var(--file-type-round,inline)] fill-transparent stroke-(--file-type-outline)"
                                        ></path>
                                        <path
                                            vectorEffect="non-scaling-stroke"
                                            d="M4 22V2h10l6 6v14Z"
                                            strokeLinejoin="miter"
                                            className="[display:var(--file-type-square,none)] fill-transparent stroke-(--file-type-outline)"
                                        ></path>
                                        <path
                                            vectorEffect="non-scaling-stroke"
                                            d="M14 2v5a1 1 0 0 0 1 1h5"
                                            className="[display:var(--file-type-round,inline)] stroke-(--file-type-outline)"
                                        ></path>
                                        <path
                                            vectorEffect="non-scaling-stroke"
                                            d="M14 2v6h6"
                                            strokeLinejoin="miter"
                                            className="[display:var(--file-type-square,none)] stroke-(--file-type-outline)"
                                        ></path>
                                    </svg>
                                    <span
                                        data-slot="file-type-label"
                                        className="style-vega:[--file-type-label-radius:10cqw] style-nova:[--file-type-label-radius:10cqw] style-maia:[--file-type-label-radius:17.5cqw] style-lyra:[--file-type-label-radius:0px] style-mira:[--file-type-label-radius:10cqw] style-luma:[--file-type-label-radius:17.5cqw] style-rhea:[--file-type-label-radius:17.5cqw] style-sera:[--file-type-label-radius:0px] style-vega:[--file-type-label-px:7cqw] style-nova:[--file-type-label-px:7cqw] style-maia:[--file-type-label-px:10.5cqw] style-lyra:[--file-type-label-px:7cqw] style-mira:[--file-type-label-px:7cqw] style-luma:[--file-type-label-px:10.5cqw] style-rhea:[--file-type-label-px:10.5cqw] style-sera:[--file-type-label-px:7cqw] absolute top-(--file-type-label-y) left-[5%] flex h-(--file-type-label-h) max-w-[95%] items-center justify-center overflow-hidden rounded-(--file-type-radius,var(--file-type-label-radius,10cqw)) bg-current px-(--file-type-label-px,7cqw) text-[min(24cqw,calc((95cqw-2*var(--file-type-label-px,7cqw))/(var(--file-type-chars)*0.72)))] font-medium whitespace-nowrap [--file-type-label-h:35%] [--file-type-label-y:45%] supports-[margin:round(1cap,1px)]:mt-[calc(round(nearest,calc(var(--file-type-label-y)+(var(--file-type-label-h)+1cap)/2),1px)-var(--file-type-label-y)-(var(--file-type-label-h)+1cap)/2)] @max-[21px]:px-[4cqw] @max-[21px]:text-[min(32.5cqw,5.8px,calc(87cqw/(var(--file-type-chars)*0.88)))] @max-[21px]:font-semibold @max-[21px]:[--file-type-label-h:45%] @max-[21px]:[--file-type-label-y:40%]"
                                        style={
                                            {
                                                "--file-type-chars":
                                                    record.appVersion.length.toString(),
                                            } as React.CSSProperties
                                        }
                                    >
                                        <span className="max-w-[min(95cqw,calc(100%+2*max(0px,var(--file-type-label-px,7cqw)-7cqw)))] shrink-0 truncate py-[0.25em] text-(--file-type-foreground) [text-box:trim-both_cap_alphabetic] @max-[21px]:max-w-full">
                                            {record.appVersion}
                                        </span>
                                    </span>
                                </span>
                            </ItemMedia>

                            <ItemContent className="min-w-0">
                                <ItemTitle className="max-w-full">
                                    <span className="truncate" title={fileName}>
                                        {fileName}
                                    </span>

                                    <Tooltip>
                                        <TooltipTrigger>
                                            <Badge
                                                variant={
                                                    record.encryption === "none"
                                                        ? "destructive"
                                                        : "secondary"
                                                }
                                                className={cn(
                                                    "relative",
                                                    record.encryption ===
                                                        "ml-kem-1024-chacha20-poly1305" &&
                                                        "border-0 py-0 font-bold text-white shadow-md shadow-rose-400/20 text-shadow-sm",
                                                )}
                                            >
                                                {record.encryption ===
                                                    "ml-kem-1024-chacha20-poly1305" && (
                                                    <>
                                                        <IconShield
                                                            stroke={3}
                                                            className="relative z-1 text-white drop-shadow-sm drop-shadow-indigo-950/60"
                                                        />
                                                        <span className="absolute top-0 left-0 z-0 size-full border-0 bg-linear-to-tr from-[#38bdf8] via-[#e63dd8] to-[#e11d48] font-bold text-white blur-sm" />
                                                    </>
                                                )}

                                                <span className="relative z-1">
                                                    {
                                                        BACKUP_ENCRYPTION_LABELS[
                                                            record.encryption
                                                        ]
                                                    }
                                                </span>
                                            </Badge>
                                        </TooltipTrigger>
                                        {record.encryption ===
                                            "ml-kem-1024-chacha20-poly1305" && (
                                            <TooltipContent>
                                                <p>
                                                    This Stash backup is
                                                    encrypted with ML-KEM-1024
                                                    (ChaCha20-Poly1305)
                                                    Post-Quantum Encryption
                                                    algorithm. This is a secure
                                                    and efficient encryption
                                                    algorithm that is resistant
                                                    to quantum attacks.
                                                </p>
                                            </TooltipContent>
                                        )}
                                    </Tooltip>
                                </ItemTitle>

                                <ItemDescription>
                                    {formatArchiveSize(record.size)}
                                    <span
                                        aria-hidden="true"
                                        className="mx-1.5 inline-block size-1 rounded-full bg-muted-foreground/40 align-middle"
                                    />
                                    <Timestamp value={record.createdAt}>
                                        {dayjs(record.createdAt).format(
                                            "D MMM YYYY H:mm a",
                                        )}
                                    </Timestamp>
                                </ItemDescription>
                            </ItemContent>

                            <ItemActions>
                                <Link
                                    href={`/_core/admin/backups/${encodeURIComponent(record.id)}/download`}
                                    download
                                >
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        className="size-10"
                                        aria-label={`Download ${fileName}`}
                                    >
                                        <IconDownload
                                            aria-hidden="true"
                                            className="size-4"
                                        />
                                    </Button>
                                </Link>
                            </ItemActions>
                        </Item>
                    );
                })}
            </ItemGroup>
        ) : (
            <p className="py-6 text-sm text-kumo-subtle">
                No local backups yet.
            </p>
        )}
    </>
);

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
