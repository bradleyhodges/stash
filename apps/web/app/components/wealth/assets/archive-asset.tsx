"use client";

import { Button } from "@repo/design-system/components/button";
import { IconArchive } from "@tabler/icons-react";
import type { JSX, ReactElement } from "react";
import { useWealthCommand } from "@/lib/wealth/client";
import { money } from "@/lib/wealth/format";
import type { Asset } from "@/lib/wealth/types";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";

export const ArchiveAsset = ({
    asset,
    trigger,
    ...dialogControl
}: {
    asset: Asset;
    trigger?: ReactElement;
} & EntryDialogControl): JSX.Element => {
    const save = useWealthCommand();

    return (
        <EntryDialog
            {...dialogControl}
            title={`Archive ${asset.name}`}
            description="Remove this asset from your current net worth. Recorded history and any linked loan are retained."
            submitLabel="Archive asset"
            buttonStyle="destructive"
            trigger={
                trigger ?? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Archive ${asset.name}`}
                        icon={<IconArchive className="size-4" />}
                    />
                )
            }
            onSubmit={(_, requestId) =>
                save({
                    action: "asset.archive",
                    id: asset.id,
                    kind: asset.kind,
                    requestId,
                })
            }
        >
            <p className="text-sm">
                {asset.name} · {money(asset.currentValue, asset.currency)}
            </p>
        </EntryDialog>
    );
};
