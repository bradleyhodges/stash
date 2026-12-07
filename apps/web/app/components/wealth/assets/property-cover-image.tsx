"use client";

import { IconPhoto } from "@tabler/icons-react";
import Image from "next/image";
import type { JSX } from "react";
import { useEffect, useState } from "react";

/** Private image requests keep the browser's session; the image optimizer must not proxy them. */
export const PropertyCoverImage = ({
    src,
    name,
}: {
    src: string;
    name: string;
}): JSX.Element => {
    const [failed, setFailed] = useState<string | null>(null);

    return (
        <div className="relative h-48 w-full overflow-hidden bg-muted sm:h-56">
            {failed === src ? (
                <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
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
};

/**
 * Previews a selected file via a temporary URL and releases it when the selection changes.
 *
 * @param props - The selected photo, saved photo and property name.
 */
export const PropertyCoverPreview = ({
    file,
    saved,
    name,
}: {
    file: File | null;
    saved: string | null;
    name: string;
}): JSX.Element | null => {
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
};
