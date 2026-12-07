"use client";

import { Button } from "@repo/design-system/components/button";
import { IconPhoto, IconTrash } from "@tabler/icons-react";
import type { JSX } from "react";
import { useState } from "react";
import { propertyPhotoError } from "@/lib/wealth/property-cover";
import { usePropertyCover } from "@/lib/wealth/property-cover-client";
import type { Asset } from "@/lib/wealth/types";
import { EntryDialog } from "../forms/entry-dialog";
import { PropertyCoverPreview } from "./property-cover-image";
import { PropertyCoverUploadButton } from "./property-cover-upload";

/**
 * Edits a cover photo with distinct drafts for an upload and removal of the saved photo.
 *
 * @param props - The property asset whose cover is being edited.
 */
export const PropertyCoverDialog = ({
    asset,
}: {
    asset: Asset;
}): JSX.Element => {
    const save = usePropertyCover();
    const [file, setFile] = useState<File | null>(null);
    const [remove, setRemove] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const existing = asset.coverPhotoUrl ?? null;

    return (
        <EntryDialog
            dirty={Boolean(file) || remove}
            title="Property cover photo"
            description={asset.name}
            trigger={
                <Button
                    variant="secondary"
                    size="sm"
                    icon={<IconPhoto className="size-4" />}
                    className="min-h-10 px-3"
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
                <p role="alert" className="text-sm text-destructive">
                    {error}
                </p>
            )}

            {remove ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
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
};
