"use client";

import { cn } from "@repo/design-system/lib/utils";
import { IconBuildingBank } from "@tabler/icons-react";
import Image from "next/image";
import { fromUrl, ParseResultType, parseDomain } from "parse-domain";
import { useState } from "react";
import { env } from "@/env";

const BRAND_FETCH_CLIENT_ID =
    env.NEXT_PUBLIC_BRANDFETCH_CLIENT_ID?.trim() || null;

type BankLogoProps = {
    src?: string | null;
    className?: string;
    containerClassName?: string;
    useDomainIcon?: boolean;
};

/** Provider images are decorative next to an institution name, with a stable fallback. */
export function BankLogo({
    src,
    className,
    containerClassName,
    useDomainIcon = false,
}: BankLogoProps) {
    const candidates = getLogoCandidates(src, useDomainIcon);

    return (
        <span
            aria-hidden="true"
            className={cn(
                "relative flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-kumo-line bg-white",
                containerClassName,
            )}
        >
            <IconBuildingBank
                className="size-4 text-gray-500"
                aria-hidden="true"
            />
            {candidates.length > 0 && (
                <LogoImage
                    key={JSON.stringify(candidates)}
                    candidates={candidates}
                    className={className}
                />
            )}
        </span>
    );
}

function LogoImage({
    candidates,
    className,
}: {
    candidates: string[];
    className?: string;
}) {
    const [candidateIndex, setCandidateIndex] = useState(0);
    const [loadedSource, setLoadedSource] = useState<string | null>(null);
    const source = candidates[candidateIndex];

    if (!source) {
        return null;
    }

    const isLoaded = loadedSource === source;

    return (
        <Image
            key={source}
            unoptimized={!isOptimizableSource(source)}
            src={source}
            alt=""
            width={28}
            height={28}
            quality={90}
            loading="lazy"
            decoding="async"
            draggable={false}
            referrerPolicy="no-referrer"
            className={cn(
                "absolute size-6 bg-white object-contain transition-opacity duration-150 motion-reduce:transition-none",
                className,
                isLoaded ? "opacity-100" : "opacity-0",
            )}
            onLoad={() => setLoadedSource(source)}
            onError={() =>
                setCandidateIndex((currentIndex) =>
                    currentIndex === candidateIndex
                        ? currentIndex + 1
                        : currentIndex,
                )
            }
        />
    );
}

function getLogoCandidates(
    src: string | null | undefined,
    useDomainIcon: boolean,
) {
    const safeSource = getSafeImageSource(src);
    const domain = getRootDomain(safeSource);
    const brandFetchSource =
        domain && BRAND_FETCH_CLIENT_ID
            ? `https://cdn.brandfetch.io/domain/${encodeURIComponent(domain)}?c=${encodeURIComponent(BRAND_FETCH_CLIENT_ID)}`
            : null;
    const iconHorseSource = domain
        ? `https://icon.horse/icon/${encodeURIComponent(domain)}`
        : null;
    const orderedCandidates = useDomainIcon
        ? [brandFetchSource, iconHorseSource, safeSource]
        : [safeSource, iconHorseSource, brandFetchSource];

    return [
        ...new Set(
            orderedCandidates.filter(
                (candidate): candidate is string => candidate !== null,
            ),
        ),
    ];
}

function getSafeImageSource(src: string | null | undefined) {
    const source = src?.trim();

    if (!source) {
        return null;
    }

    if (
        source.startsWith("/") &&
        !source.startsWith("//") &&
        !source.includes("\\")
    ) {
        return source;
    }

    try {
        const url = new URL(source);
        return url.protocol === "https:" && !url.username && !url.password
            ? source
            : null;
    } catch {
        return null;
    }
}

function getRootDomain(source: string | null) {
    if (!source || source.startsWith("/")) {
        return null;
    }

    const parseResult = parseDomain(fromUrl(source));

    if (
        parseResult.type === ParseResultType.Listed &&
        parseResult.domain !== undefined
    ) {
        const { domain, topLevelDomains } = parseResult;
        return `${domain}.${topLevelDomains.join(".")}`;
    }

    return null;
}

function isOptimizableSource(source: string) {
    if (source.startsWith("/")) {
        return true;
    }

    const { hostname } = new URL(source);
    return hostname === "cdn.brandfetch.io" || hostname === "icon.horse";
}
