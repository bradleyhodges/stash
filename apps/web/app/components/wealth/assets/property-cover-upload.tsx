"use client";

import { Button } from "@repo/design-system/components/button";
import { IconPhoto, IconUpload, IconX } from "@tabler/icons-react";
import type { JSX } from "react";
import { useRef, useState } from "react";
import {
    PROPERTY_PHOTO_MAX_BYTES,
    PROPERTY_PHOTO_TYPES,
} from "@/lib/wealth/property-cover";

/** The dialog owns selection and validation so clearing or replacing a photo stays in sync. */
export const PropertyCoverUploadButton = ({
    file,
    onChange,
}: {
    file: File | null;
    onChange: (file: File | null) => void;
}): JSX.Element => {
    const input = useRef<HTMLInputElement>(null);
    const dragDepth = useRef(0);
    const [isDragging, setIsDragging] = useState(false);

    return (
        <div className="flex flex-col gap-2">
            <div className="relative">
                <div
                    role="group"
                    aria-label="Cover photo upload"
                    className="relative flex min-h-52 flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-input p-4 transition-colors has-disabled:pointer-events-none has-disabled:opacity-50 has-[input:focus]:border-ring has-[input:focus]:ring-[3px] has-[input:focus]:ring-ring/50 data-[dragging=true]:bg-accent/50"
                    data-dragging={isDragging || undefined}
                    onDragEnter={(event) => {
                        event.preventDefault();
                        dragDepth.current += 1;
                        setIsDragging(true);
                    }}
                    onDragLeave={(event) => {
                        event.preventDefault();
                        dragDepth.current = Math.max(0, dragDepth.current - 1);
                        if (!dragDepth.current) setIsDragging(false);
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                        event.preventDefault();
                        dragDepth.current = 0;
                        setIsDragging(false);
                        const selected = event.dataTransfer.files[0];
                        if (selected) onChange(selected);
                    }}
                >
                    <input
                        ref={input}
                        type="file"
                        accept={PROPERTY_PHOTO_TYPES.join(",")}
                        aria-label="Choose a cover photo"
                        className="sr-only"
                        onChange={(event) => {
                            const selected = event.target.files?.[0];
                            if (selected) onChange(selected);
                            event.target.value = "";
                        }}
                    />

                    <div className="flex flex-col items-center justify-center px-4 py-3 text-center">
                        <div
                            aria-hidden="true"
                            className="mb-2 flex size-11 shrink-0 items-center justify-center rounded-full border bg-background"
                        >
                            <IconPhoto
                                aria-hidden="true"
                                className="size-4 opacity-60"
                            />
                        </div>

                        <p className="mb-1.5 text-sm font-medium">
                            Drop your image here
                        </p>

                        <p className="text-xs text-muted-foreground">
                            JPEG, PNG or WebP · up to{" "}
                            {PROPERTY_PHOTO_MAX_BYTES / (1024 * 1024)} MB.
                            Landscape photos work best.
                        </p>

                        <Button
                            type="button"
                            className="mt-4"
                            onClick={() => input.current?.click()}
                            variant="primary"
                        >
                            <IconUpload
                                aria-hidden="true"
                                className="-ms-1 size-4 opacity-60"
                            />
                            Select image
                        </Button>
                    </div>
                </div>

                {file && (
                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 rounded-xl border px-4 py-2">
                            <div className="flex items-center gap-3 overflow-hidden">
                                <IconPhoto
                                    aria-hidden="true"
                                    className="size-4 shrink-0 opacity-60"
                                />

                                <div className="min-w-0">
                                    <p className="truncate text-[13px] font-medium">
                                        {file.name}
                                    </p>
                                </div>
                            </div>

                            <Button
                                type="button"
                                aria-label="Remove file"
                                className="-me-2 size-8 text-muted-foreground/80 hover:bg-transparent hover:text-foreground"
                                onClick={() => onChange(null)}
                                variant="ghost"
                            >
                                <IconX aria-hidden="true" className="size-4" />
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
