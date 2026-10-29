"use client";

import { cn } from "@repo/design-system/lib/utils";
import { IconBuildingBank } from "@tabler/icons-react";
import Image from "next/image";
import { fromUrl, ParseResultType, parseDomain } from "parse-domain";
import { useState } from "react";

import { useInstanceIdentity } from "@/app/context/instance-config";

type BankLogoProps = {
    src?: string | null;
    className?: string;
    containerClassName?: string;
    iconClassName?: string;
    useDomainIcon?: boolean;
    style?: React.CSSProperties;
} & React.HTMLAttributes<HTMLSpanElement>;

/** Bank logos share the Brandfetch-first flow, with provider images and a glyph as fallbacks. */
export function BankLogo({
    src,
    className,
    containerClassName,
    iconClassName,
    useDomainIcon = true,
    style,
    ...props
}: BankLogoProps) {
    const { brandfetchClientId } = useInstanceIdentity();
    const candidates = getLogoCandidates(
        src,
        useDomainIcon,
        brandfetchClientId,
    );

    return (
        <span
            aria-hidden="true"
            className={cn(
                "relative flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-kumo-line bg-white",
                containerClassName,
            )}
            style={style}
            data-slot="bank-logo"
            {...props}
        >
            <IconBuildingBank
                className={cn("size-4 text-gray-500", iconClassName)}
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
            unoptimized
            src={source}
            alt=""
            width={28}
            height={28}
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
    brandfetchClientId: string,
) {
    const safeSource = getSafeImageSource(src);
    const domain = getRootDomain(safeSource);
    const brandFetchSource =
        domain && brandfetchClientId
            ? `https://cdn.brandfetch.io/domain/${encodeURIComponent(domain)}/w/56/h/56/fallback/404/type/icon?c=${encodeURIComponent(brandfetchClientId)}`
            : null;
    const iconHorseSource = domain
        ? `https://icon.horse/icon/${encodeURIComponent(domain)}`
        : null;
    const sharedSource = domain
        ? `/_core/logos?domain=${encodeURIComponent(domain)}`
        : null;
    const orderedCandidates = useDomainIcon
        ? [sharedSource, brandFetchSource, iconHorseSource, safeSource]
        : [safeSource, sharedSource, iconHorseSource, brandFetchSource];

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
