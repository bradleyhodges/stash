"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    type FileWithPreview,
    useFileUpload,
} from "@repo/design-system/hooks/use-file-upload";
import { IconPhoto, IconTrash } from "@tabler/icons-react";
import { AlertCircleIcon, ImageIcon, UploadIcon, XIcon } from "lucide-react";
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
                    loading="eager"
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
                    variant="secondary"
                    size="sm"
                    icon={<IconPhoto className="size-4" />}
                    className="h-auto! min-h-[unset]! scale-95 px-3 py-1.5! opacity-0 transition-all group-hover/cover:scale-100 group-hover/cover:opacity-100"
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
            <Preview
                file={file}
                saved={remove ? null : existing}
                name={asset.name}
            />

            {/* <Field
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
            /> */}

            {!(existing || file) ||
                (remove && (
                    <PropertyCoverUploadButton
                        onChange={(file) => {
                            console.log(file);
                            const selected = file?.file;
                            if (!selected) return;
                            const failure = propertyPhotoError(selected);
                            setError(failure);
                            setFile(failure ? null : (selected as File));
                            if (!failure) setRemove(false);
                        }}
                    />
                ))}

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

const PropertyCoverUploadButton = ({
    onChange,
}: {
    onChange: (file: FileWithPreview | null) => void;
}) => {
    const maxSizeMB = 2;
    const maxSize = maxSizeMB * 1024 * 1024; // 2MB default

    const [
        { files, isDragging, errors },
        {
            handleDragEnter,
            handleDragLeave,
            handleDragOver,
            handleDrop,
            removeFile,
            openFileDialog,
            getInputProps,
        },
    ] = useFileUpload({
        accept: "image/jpeg,image/jpg,image/png,image/webp",
        maxSize,
        multiple: false,
        onFilesChange: (files) => {
            onChange(files[0] ?? null);
        },
    });
    const file = files[0];

    return (
        <div className="flex flex-col gap-2">
            <div className="relative">
                {/* Drop area */}
                <div
                    role="button"
                    tabIndex={0}
                    className="relative flex min-h-52 flex-col items-center justify-center overflow-hidden rounded-xl border border-input border-dashed p-4 transition-colors has-disabled:pointer-events-none has-[input:focus]:border-ring has-[input:focus]:border-ring has-disabled:opacity-50 has-[input:focus]:ring-[3px] has-[input:focus]:ring-ring/50 data-[dragging=true]:bg-accent/50"
                    data-dragging={isDragging || undefined}
                    onDragEnter={handleDragEnter}
                    onDragLeave={handleDragLeave}
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                >
                    <input
                        {...getInputProps()}
                        aria-label="Upload image file"
                        className="sr-only"
                        disabled={Boolean(file)}
                    />
                    <div className="flex flex-col items-center justify-center px-4 py-3 text-center">
                        <div
                            aria-hidden="true"
                            className="mb-2 flex size-11 shrink-0 items-center justify-center rounded-full border bg-background"
                        >
                            <ImageIcon className="size-4 opacity-60" />
                        </div>
                        <p className="mb-1.5 font-medium text-sm">
                            Drop your image here
                        </p>
                        <p className="text-muted-foreground text-xs">
                            SVG, PNG, JPG or GIF (max. {maxSizeMB}MB)
                        </p>

                        <Button
                            className="mt-4"
                            onClick={openFileDialog}
                            variant="primary"
                        >
                            <UploadIcon
                                aria-hidden="true"
                                className="-ms-1 size-4 opacity-60"
                            />
                            Select image
                        </Button>
                    </div>
                </div>

                {/* File list */}
                {file && (
                    <div className="space-y-2">
                        <div
                            className="flex items-center justify-between gap-2 rounded-xl border px-4 py-2"
                            key={file.id}
                        >
                            <div className="flex items-center gap-3 overflow-hidden">
                                <IconPhoto
                                    aria-hidden="true"
                                    className="size-4 shrink-0 opacity-60"
                                />
                                <div className="min-w-0">
                                    <p className="truncate font-medium text-[13px]">
                                        {file.file.name}
                                    </p>
                                </div>
                            </div>

                            <Button
                                aria-label="Remove file"
                                className="-me-2 size-8 text-muted-foreground/80 hover:bg-transparent hover:text-foreground"
                                onClick={() => removeFile(files[0]?.id)}
                                variant="ghost"
                            >
                                <XIcon aria-hidden="true" className="size-4" />
                            </Button>
                        </div>
                    </div>
                )}
            </div>

            {errors.length > 0 && (
                <div
                    className="flex items-center gap-1 text-destructive text-xs"
                    role="alert"
                >
                    <AlertCircleIcon className="size-3 shrink-0" />
                    <span>{errors[0]}</span>
                </div>
            )}
        </div>
    );
};
