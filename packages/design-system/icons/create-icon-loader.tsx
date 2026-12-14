"use client";

import {
    createReactComponent,
    type IconNode,
    type IconProps,
    type TablerIcon,
} from "@tabler/icons-react";
import { type JSX, Suspense, use } from "react";

type IconModule = Record<string, unknown>;

const iconPromiseCaches = new Map<
    string,
    Map<string, Promise<TablerIcon | null>>
>();

const getCache = (libraryName: string) => {
    let cache = iconPromiseCaches.get(libraryName);
    if (!cache) {
        cache = new Map();
        iconPromiseCaches.set(libraryName, cache);
    }
    return cache;
};

export const isIconNode = (data: unknown): data is IconNode => {
    return Array.isArray(data);
};

const resolveIcon = (name: string, raw: unknown): TablerIcon | null => {
    if (!raw) return null;

    if (isIconNode(raw)) {
        return createReactComponent("outline", name, name, raw);
    }

    if (typeof raw === "function" || typeof raw === "object") {
        return raw as TablerIcon;
    }

    return null;
};

export const createIconLoader = (
    libraryName: string,
): (({
    name,
    stroke,
    ...props
}: { name: string } & IconProps) => JSX.Element | null) => {
    const cache = getCache(libraryName);

    function loadIcon(name: string): Promise<TablerIcon | null> {
        const existing = cache.get(name);
        if (existing) return existing;

        // 1. Prefer per-icon module path if your build splits icons into ./__library__/IconName
        // 2. Fall back to ./__library__ if using a single generated dictionary
        const promise = import(`./__${libraryName}__/${name}`)
            .then((mod: IconModule) =>
                resolveIcon(name, mod.default ?? mod[name]),
            )
            .catch(() =>
                import(`./__${libraryName}__`)
                    .then((mod: IconModule) => resolveIcon(name, mod[name]))
                    .catch(() => null),
            );

        cache.set(name, promise);
        return promise;
    }

    const IconInner = ({
        name,
        stroke = 2,
        ...props
    }: { name: string } & IconProps) => {
        const IconComponent = use(loadIcon(name));
        if (!IconComponent) return null;
        return <IconComponent stroke={stroke} {...props} />;
    };

    const IconLoader = ({
        name,
        stroke = 2,
        size = 24,
        ...props
    }: { name: string } & IconProps) => {
        if (!name) return null;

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
                <IconInner name={name} stroke={stroke} size={size} {...props} />
            </Suspense>
        );
    };

    return IconLoader;
};
