"use client";

import { cn } from "@repo/design-system/lib/utils";
import { IconBuildingBank } from "@tabler/icons-react";
import Image from "next/image";
import { fromUrl, ParseResultType, parseDomain } from "parse-domain";
import { type ReactElement, useState } from "react";
import { useInstanceIdentity } from "@/app/context/instance-config";
import { getSafeImageSource } from "@/lib/wealth/image-source";

const MAX_CACHED_LOGO_HOSTS = 256;
const LOGO_DOMAINS = new Map<string, string | null>();

type BankLogoProps = {
    src?: string | null;
    className?: string;
    containerClassName?: string;
    iconClassName?: string;
    useDomainIcon?: boolean;
    privateLookupOnly?: boolean;
    style?: React.CSSProperties;
} & React.HTMLAttributes<HTMLSpanElement>;

/** Check shared artwork before external bank images, retaining the existing provider and glyph fallbacks. */
export const BankLogo = ({
    src,
    className,
    containerClassName,
    iconClassName,
    useDomainIcon = true,
    privateLookupOnly = false,
    style,
    ...props
}: BankLogoProps): ReactElement => {
    const { brandfetchClientId } = useInstanceIdentity();
    const candidates = getLogoCandidates(
        src,
        useDomainIcon,
        brandfetchClientId,
        privateLookupOnly,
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
};

/** Show the glyph until an image loads and advance through failed candidates without layout changes. */
const LogoImage = ({
    candidates,
    className,
}: {
    candidates: string[];
    className?: string;
}): ReactElement | null => {
    const [candidateIndex, setCandidateIndex] = useState(0);
    const [loadedSource, setLoadedSource] = useState<string | null>(null);
    const source = candidates[candidateIndex];

    if (!source) return null;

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
};

/** Insert the private core lookup before remote candidates without changing their fallback preference. */
const getLogoCandidates = (
    src: string | null | undefined,
    useDomainIcon: boolean,
    brandfetchClientId: string,
    privateLookupOnly: boolean,
): string[] => {
    const safeSource = getSafeImageSource(src);
    const domain = getRootDomain(safeSource);
    const sharedSource = domain
        ? `/_core/logos?domain=${encodeURIComponent(domain)}`
        : null;
    // Keep account dashboard lookups on this instance even when the cache misses.
    if (privateLookupOnly)
        return [safeSource?.startsWith("/") ? safeSource : sharedSource].filter(
            (source) => source !== null,
        );

    const brandFetchSource =
        domain && brandfetchClientId
            ? `https://cdn.brandfetch.io/domain/${encodeURIComponent(domain)}/w/56/h/56/fallback/404/type/icon?c=${encodeURIComponent(brandfetchClientId)}`
            : null;
    const iconHorseSource = domain
        ? `https://icon.horse/icon/${encodeURIComponent(domain)}`
        : null;
    const orderedCandidates = useDomainIcon
        ? [sharedSource, brandFetchSource, iconHorseSource, safeSource]
        : safeSource?.startsWith("/")
          ? [safeSource, sharedSource, iconHorseSource, brandFetchSource]
          : [sharedSource, safeSource, iconHorseSource, brandFetchSource];

    return [
        ...new Set(
            orderedCandidates.filter(
                (candidate): candidate is string => candidate !== null,
            ),
        ),
    ];
};

/**
 * Resolves the registered domain for a safe external logo source.
 *
 * @param source - The validated image path or URL.
 * @returns The registered domain, if the public suffix parser recognizes one.
 */
const getRootDomain = (source: string | null): string | null => {
    if (!source || source.startsWith("/")) return null;

    // Many rows share an institution host even when the image paths and queries differ
    const host = fromUrl(source);
    if (typeof host !== "string") return null;

    const cached = LOGO_DOMAINS.get(host);
    if (cached !== undefined) return cached;

    const result = parseDomain(host);
    const domain =
        result.type === ParseResultType.Listed && result.domain !== undefined
            ? `${result.domain}.${result.topLevelDomains.join(".")}`
            : null;

    // Hold a bounded set of hostnames and cache unlisted results as well
    if (LOGO_DOMAINS.size >= MAX_CACHED_LOGO_HOSTS) {
        const oldest = LOGO_DOMAINS.keys().next();
        if (!oldest.done) LOGO_DOMAINS.delete(oldest.value);
    }

    LOGO_DOMAINS.set(host, domain);

    return domain;
};
