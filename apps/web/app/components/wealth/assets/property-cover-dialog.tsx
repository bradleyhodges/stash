"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconPhoto, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { propertyPhotoError } from "@/lib/wealth/property-cover";
import { usePropertyCover } from "@/lib/wealth/property-cover-client";
import type { Asset } from "@/lib/wealth/types";
import { EntryDialog } from "../forms/entry-dialog";
import { PropertyCoverPreview } from "./property-cover-image";
import { PropertyCoverUploadButton } from "./property-cover-upload";

export function PropertyCoverDialog({ asset }: { asset: Asset }) {
    const save = usePropertyCover();
    const [file, setFile] = useState<File | null>(null);
    const [remove, setRemove] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const existing = asset.coverPhotoUrl ?? null;
    return (
        <EntryDialog
            title="Property cover photo"
            description={asset.name}
            trigger={
                <Button
                    variant="secondary"
                    size="sm"
                    icon={<IconPhoto className="size-4" />}
                    className="h-auto! min-h-[unset]! scale-95 px-3 py-1.5! opacity-0 transition-all focus-visible:scale-100 focus-visible:opacity-100 group-hover/cover:scale-100 group-hover/cover:opacity-100"
                    aria-label={existing ? "Change photo" : "Add cover photo"}
                >
                    {existing ? "Change photo" : "Add cover photo"}
                </Button>
            }
            onOpen={() => {
                setFile(null);
                setRemove(false);
                setError(null);
            }}
            submitDisabled={(!file && !remove) || Boolean(error)}
            onSubmit={() => save(asset.id, remove ? null : file)}
        >
            <PropertyCoverPreview
                file={file}
                saved={remove ? null : existing}
                name={asset.name}
            />
            <PropertyCoverUploadButton
                file={file}
                onChange={(selected) => {
                    const failure = selected
                        ? propertyPhotoError(selected)
                        : null;
                    setError(failure);
                    setFile(failure ? null : selected);
                    if (selected && !failure) setRemove(false);
                }}
            />
            {error && (
                <p role="alert" className="text-destructive text-sm">
                    {error}
                </p>
            )}
            {remove ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground text-sm">
                    <p>The cover photo will be removed when you save.</p>
                    <Button
                        variant="secondary"
                        onClick={() => setRemove(false)}
                    >
                        Undo
                    </Button>
                </div>
            ) : (
                (existing || file) && (
                    <div className="flex w-full items-center justify-center">
                        <Button
                            variant="secondary-destructive"
                            icon={<IconTrash className="size-4" />}
                            onClick={() => {
                                setFile(null);
                                setRemove(Boolean(existing));
                                setError(null);
                            }}
                        >
                            {existing ? "Remove photo" : "Clear selection"}
                        </Button>
                    </div>
                )
            )}
        </EntryDialog>
    );
}
