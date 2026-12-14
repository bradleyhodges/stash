"use client";

import {
    type TransactionSelection,
    transactionQueryParams,
} from "@repo/database/transactions/filters";
import { Button } from "@repo/design-system/components/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import { cn } from "@repo/design-system/lib/utils";
import { IconDownload } from "@tabler/icons-react";
import type { JSX } from "react";
import { useState } from "react";
import { toast } from "sonner";
import type { TransactionExportFormat } from "@/lib/transactions/export";

export const TransactionExport = ({
    filters,
    disabled,
    triggerClassName,
}: {
    filters: TransactionSelection;
    disabled?: boolean;
    triggerClassName?: string;
}): JSX.Element => {
    const [pending, setPending] = useState(false);

    /**
     * Downloads the selected export format with the current transaction filters and prevents
     * overlapping requests.
     *
     * @param format - The requested export file format.
     */
    const download = async (format: TransactionExportFormat): Promise<void> => {
        if (pending) return;
        setPending(true);

        try {
            // Reuse the list's query parameters so the export contains the same selection
            const params = transactionQueryParams(filters);
            params.set("format", format);

            const response = await fetch(`/api/transactions/export?${params}`, {
                cache: "no-store",
                signal: AbortSignal.timeout(120_000),
            });
            if (!response.ok) {
                const body = await response.json();
                throw new Error(body.error || "Unable to export transactions");
            }

            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `transactions-${new Date().toISOString().slice(0, 10)}.${format}`;
            document.body.append(link);
            link.click();
            link.remove();

            // Give the browser time to begin consuming the download before revocation.
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : "Unable to export transactions",
            );
        } finally {
            setPending(false);
        }
    };

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                disabled={disabled || pending}
                render={
                    <Button
                        variant="secondary"
                        loading={pending}
                        icon={
                            <IconDownload
                                stroke={2}
                                className="size-4 opacity-60"
                            />
                        }
                        className={cn(
                            "min-w-0 bg-white text-base font-medium data-placeholder:text-muted-foreground",
                            triggerClassName,
                        )}
                    />
                }
            >
                {pending ? "Exporting…" : "Export"}
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="min-w-56">
                <DropdownMenuGroup>
                    <DropdownMenuLabel>
                        All matching transactions
                    </DropdownMenuLabel>

                    <DropdownMenuItem onClick={() => void download("csv")}>
                        CSV spreadsheet (.csv)
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => void download("json")}>
                        JSON (.json)
                    </DropdownMenuItem>

                    <DropdownMenuItem onClick={() => void download("txt")}>
                        Tab-separated text (.txt)
                    </DropdownMenuItem>
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
};
