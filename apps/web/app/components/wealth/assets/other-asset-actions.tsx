"use client";

import { Button } from "@repo/design-system/components/button";
import { createDialogHandle } from "@repo/design-system/components/dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import {
    IconArchive,
    IconDots,
    IconMoneybagEdit,
    IconPencil,
} from "@tabler/icons-react";
import type { JSX } from "react";
import { useRef, useState } from "react";
import type { Liability, OtherAsset } from "@/lib/wealth/types";
import { ArchiveAsset } from "./archive-asset";
import { AssetDialog } from "./asset-dialog";
import { ValueDialog } from "./value-dialog";

/**
 * Uses independent dialog handles for recording value, editing and archiving an asset.
 *
 * @param props - The asset and its available financing records.
 */
export const OtherAssetActions = ({
    asset,
    loans,
}: {
    asset: OtherAsset;
    loans: Liability[];
}): JSX.Element => {
    const actionTrigger = useRef<HTMLButtonElement>(null);
    const [valuationDialog] = useState(() => createDialogHandle());
    const [editDialog] = useState(() => createDialogHandle());
    const [archiveDialog] = useState(() => createDialogHandle());

    return (
        <div className="flex items-center gap-1">
            <DropdownMenu>
                <DropdownMenuTrigger
                    ref={actionTrigger}
                    render={
                        <Button
                            variant="secondary"
                            className="h-8! min-h-[unset]! w-auto!"
                        />
                    }
                >
                    <IconDots
                        stroke={3}
                        aria-hidden="true"
                        className="size-5 shrink-0 grow-0 opacity-60"
                    />

                    <span className="sr-only">Actions</span>
                </DropdownMenuTrigger>

                <DropdownMenuContent
                    side="top"
                    align="end"
                    className="w-fit min-w-42"
                >
                    <DropdownMenuGroup>
                        {asset.other.type === "other" && (
                            <>
                                <DropdownMenuItem
                                    onClick={() => valuationDialog.open(null)}
                                >
                                    <IconMoneybagEdit
                                        stroke={2}
                                        aria-hidden="true"
                                        className="size-4 text-[#898989]/80! transition-colors"
                                    />

                                    <span>Record asset valuation</span>
                                </DropdownMenuItem>

                                <DropdownMenuSeparator />
                            </>
                        )}

                        <DropdownMenuItem onClick={() => editDialog.open(null)}>
                            <IconPencil
                                stroke={2}
                                aria-hidden="true"
                                className="size-4 text-[#898989]/80! transition-colors"
                            />

                            <span>Modify</span>
                        </DropdownMenuItem>
                    </DropdownMenuGroup>

                    <DropdownMenuSeparator />

                    <DropdownMenuGroup>
                        <DropdownMenuItem
                            variant="destructive"
                            onClick={() => archiveDialog.open(null)}
                        >
                            <IconArchive
                                stroke={2}
                                aria-hidden="true"
                                className="size-4 transition-colors"
                            />

                            <span>Archive</span>
                        </DropdownMenuItem>
                    </DropdownMenuGroup>
                </DropdownMenuContent>
            </DropdownMenu>

            <ValueDialog
                asset={asset}
                handle={valuationDialog}
                finalFocus={actionTrigger}
            />

            <AssetDialog
                kind="other"
                asset={asset}
                liabilities={loans}
                handle={editDialog}
                finalFocus={actionTrigger}
            />

            <ArchiveAsset
                asset={asset}
                handle={archiveDialog}
                finalFocus={actionTrigger}
            />
        </div>
    );
};
