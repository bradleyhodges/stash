"use client";

import { cn } from "@repo/design-system/lib/utils";
import { IconPhoto } from "@tabler/icons-react";
import Image, { type ImageProps } from "next/image";
import type { JSX } from "react";
import { useState } from "react";

export const VehicleImage = ({
    src,
    name,
    className,
    containerClassName,
    placeholderClassName,
    ...props
}: {
    src: string;
    name: string;
    containerClassName?: string;
    placeholderClassName?: string;
    alt?: string;
} & Omit<ImageProps, "src" | "alt">): JSX.Element => {
    const [failed, setFailed] = useState<string | null>(null);

    return (
        <div
            className={cn(
                "relative h-48 w-full overflow-hidden sm:h-56",
                containerClassName,
            )}
        >
            {failed === src ? (
                <div
                    className={cn(
                        "flex h-full items-center justify-center gap-2 text-sm text-muted-foreground",
                        placeholderClassName,
                    )}
                >
                    <IconPhoto className="size-5" aria-hidden="true" /> Image
                    unavailable
                </div>
            ) : (
                <Image
                    {...props}
                    unoptimized
                    src={src}
                    alt={`Image of ${name}`}
                    fill
                    sizes="(max-width: 1280px) 100vw, 50vw"
                    style={{ mixBlendMode: "multiply" }}
                    className={cn(
                        "h-auto w-full object-cover mix-blend-multiply",
                        className,
                    )}
                    onError={() => setFailed(src)}
                    loading="eager"
                />
            )}
        </div>
    );
};
