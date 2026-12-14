"use client";

import type { IconNode, IconProps, TablerIcon } from "@tabler/icons-react";
import dynamicImports from "@tabler/icons-react/dynamic-imports";
import { type JSX, Suspense, use } from "react";

// Match the component names in registry examples to Tabler's kebab-case module keys
const TABLER_LOADERS = new Map(
    Object.entries(dynamicImports).map(([name, load]) => {
        const component = name
            .split("-")
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join("");

        return [`Icon${component}`, load];
    }),
);

export const isIconNode = (data: unknown): data is IconNode => {
    return Array.isArray(data);
};

type LoaderProps = { name: string } & IconProps;

/** Creates a Suspense loader for registry icons backed by installed modules. */
export const createIconLoader = (
    libraryName: string,
): ((props: LoaderProps) => JSX.Element | null) => {
    const cache = new Map<string, Promise<TablerIcon | null>>();

    return ({ name, stroke = 2, size = 24, ...props }) => {
        // Unknown names never become import paths
        const load =
            libraryName === "tabler" ? TABLER_LOADERS.get(name) : undefined;
        if (!load) return null;

        // Reuse the same promise across suspended renders of one icon
        let icon = cache.get(name);
        if (!icon) {
            icon = load()
                .then((module) => module.default)
                .catch((error) => {
                    console.debug("Could not load the requested icon.", error);
                    return null;
                });
            cache.set(name, icon);
        }

        return (
            <Suspense
                fallback={
                    <span
                        aria-hidden="true"
                        style={{
                            display: "inline-block",
                            width: size,
                            height: size,
                            flexShrink: 0,
                        }}
                    />
                }
            >
                <IconInner icon={icon} stroke={stroke} size={size} {...props} />
            </Suspense>
        );
    };
};

/** Suspends within the size-preserving fallback while the requested module loads. */
const IconInner = ({
    icon,
    ...props
}: { icon: Promise<TablerIcon | null> } & IconProps): JSX.Element | null => {
    const IconComponent = use(icon);

    return IconComponent ? <IconComponent {...props} /> : null;
};
