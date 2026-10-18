import type { ComponentType } from "react";

/** Shared soft-edge mask for chart background textures. */
export function BackgroundDefinitions({
    PatternComponent,
    patternId,
    maskId,
    filterId,
}: {
    PatternComponent: ComponentType<{ id: string }>;
    patternId: string;
    maskId: string;
    filterId: string;
}) {
    return (
        <defs>
            <PatternComponent id={patternId} />
            {/* Gaussian blur filter for soft edge fade */}
            <filter id={filterId}>
                <feGaussianBlur stdDeviation="25" />
            </filter>
            {/* Mask: a slightly inset white rect with blur creates smooth transparent edges */}
            <mask id={maskId} maskUnits="userSpaceOnUse">
                <rect
                    x="8%"
                    y="20%"
                    width="85%"
                    height="60%"
                    fill="white"
                    filter={`url(#${filterId})`}
                />
            </mask>
        </defs>
    );
}
