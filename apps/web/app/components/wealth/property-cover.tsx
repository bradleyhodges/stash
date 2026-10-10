"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconPhoto, IconTrash } from "@tabler/icons-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { propertyPhotoError } from "@/lib/wealth/property-cover";
import { usePropertyCover } from "@/lib/wealth/property-cover-client";
import type { Asset } from "@/lib/wealth/types";
import { EntryDialog, Field } from "./form";

/** Private image requests keep the browser's session; the image optimizer must not proxy them. */
export function PropertyCoverImage({
    src,
    name,
}: {
    src: string;
    name: string;
}) {
    const [failed, setFailed] = useState<string | null>(null);
    return (
        <div className="relative h-48 w-full overflow-hidden bg-muted sm:h-56">
            {failed === src ? (
                <div className="flex h-full items-center justify-center gap-2 text-muted-foreground text-sm">
                    <IconPhoto className="size-5" aria-hidden="true" /> Photo
                    unavailable
                </div>
            ) : (
                <Image
                    unoptimized
                    src={src}
                    alt={`Cover photo of ${name}`}
                    fill
                    sizes="(max-width: 1280px) 100vw, 50vw"
                    className="object-cover"
                    onError={() => setFailed(src)}
                />
            )}
        </div>
    );
}

function Preview({
    file,
    saved,
    name,
}: {
    file: File | null;
    saved: string | null;
    name: string;
}) {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        if (!file) {
            setUrl(null);
            return;
        }
        const next = URL.createObjectURL(file);
        setUrl(next);
        return () => URL.revokeObjectURL(next);
    }, [file]);
    const src = file ? url : saved;
    return src ? (
        <div className="overflow-hidden rounded-lg border">
            <PropertyCoverImage src={src} name={name} />
        </div>
    ) : null;
}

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
                    variant="ghost"
                    size="sm"
                    icon={<IconPhoto className="size-4" />}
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
            <Preview
                file={file}
                saved={remove ? null : existing}
                name={asset.name}
            />
            <Field
                label="Choose a cover photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hint="JPEG, PNG or WebP · up to 4 MB. Landscape photos work best."
                onChange={(event) => {
                    const selected = event.target.files?.[0];
                    if (!selected) return;
                    const failure = propertyPhotoError(selected);
                    setError(failure);
                    setFile(failure ? null : selected);
                    if (!failure) setRemove(false);
                    event.target.value = "";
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
                    <Button variant="ghost" onClick={() => setRemove(false)}>
                        Undo
                    </Button>
                </div>
            ) : (
                (existing || file) && (
                    <Button
                        variant="ghost"
                        icon={<IconTrash className="size-4" />}
                        onClick={() => {
                            setFile(null);
                            setRemove(Boolean(existing));
                            setError(null);
                        }}
                    >
                        {existing ? "Remove photo" : "Clear selection"}
                    </Button>
                )
            )}
        </EntryDialog>
    );
}
