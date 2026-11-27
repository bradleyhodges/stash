"use client";

import { merchantDomain } from "@repo/database/merchants/identity";
import { cn } from "@repo/design-system/lib/utils";
import { IconBuildingStore } from "@tabler/icons-react";
import Image from "next/image";
import { type ReactElement, type ReactNode, useState } from "react";

import { useInstanceIdentity } from "@/app/context/instance-config";

/** Cached artwork takes priority; website icons fill gaps without downloading arbitrary URLs server-side. */
export const BusinessLogo = ({
    sources = [],
    domain,
    className,
    containerClassName,
    iconClassName,
    fallback,
}: {
    sources?: (string | null | undefined)[];
    domain?: string | null;
    className?: string;
    containerClassName?: string;
    iconClassName?: string;
    fallback?: ReactNode;
}): ReactElement => {
    const host = merchantDomain(domain);
    const { brandfetchClientId: client } = useInstanceIdentity();
    const local: string[] = [];
    const remote: string[] = [];

    // Classify each supplied logo once, retaining the caller's order within each group.
    for (const source of sources) {
        if (!source) continue;
        if (
            source.startsWith("https://") ||
            source.startsWith("http://") ||
            source.startsWith("//")
        )
            remote.push(source);
        else local.push(source);
    }

    // Keep private and bundled artwork first, then check the shared cache before any external image.
    const candidates = [
        ...new Set(
            [
                ...local,
                host ? `/_core/logos?domain=${encodeURIComponent(host)}` : null,
                ...remote,
                host && client
                    ? `https://cdn.brandfetch.io/domain/${encodeURIComponent(host)}/w/80/h/80/fallback/404/type/icon?c=${encodeURIComponent(client)}`
                    : null,
                host
                    ? `https://icon.horse/icon/${encodeURIComponent(host)}`
                    : null,
            ].filter((source): source is string => Boolean(source)),
        ),
    ];

    return (
        <span
            aria-hidden="true"
            className={cn(
                "relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-300/60 bg-white p-1",
                containerClassName,
            )}
        >
            {fallback ?? (
                <IconBuildingStore
                    className={cn("size-5 text-gray-500", iconClassName)}
                />
            )}
            <BusinessImage
                key={JSON.stringify(candidates)}
                candidates={candidates}
                className={className}
            />
        </span>
    );
};

/** Advance only the failed candidate; the glyph remains visible until a replacement loads. */
const BusinessImage = ({
    candidates,
    className,
}: {
    candidates: string[];
    className?: string;
}): ReactElement | null => {
    const [index, setIndex] = useState(0);
    const [loaded, setLoaded] = useState<string | null>(null);
    const src = candidates[index];
    if (!src) return null;

    return (
        <Image
            key={src}
            unoptimized
            src={src}
            alt=""
            width={40}
            height={40}
            loading="lazy"
            referrerPolicy="no-referrer"
            className={cn(
                "absolute size-[calc(100%-0.5rem)] rounded-full bg-white object-contain",
                loaded === src ? "opacity-100" : "opacity-0",
                className,
            )}
            onLoad={() => setLoaded(src)}
            onError={() =>
                setIndex((current) =>
                    current === index ? current + 1 : current,
                )
            }
        />
    );
};
