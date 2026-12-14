"use client";

import { IconSquare } from "@tabler/icons-react";
import * as React from "react";
import { lazy, Suspense } from "react";

const IconTabler = lazy(() =>
    import("../icons/icon-tabler").then((mod) => ({
        default: mod.IconTabler,
    })),
);

/** Resolves a registry icon in the browser without passing the selector to the SVG. */
export const IconPlaceholder = ({
    tabler: iconName,
    ...props
}: {
    tabler: string;
} & React.ComponentProps<"svg">): React.ReactElement | null => {
    const [mounted, setMounted] = React.useState(false);

    // Keep the server and initial client render independent of the lazy library
    React.useEffect(() => {
        setMounted(true);
    }, []);

    if (!iconName || !mounted) return null;

    return (
        <Suspense
            key={`tabler-${iconName}`}
            fallback={<IconSquare {...props} />}
        >
            <IconTabler name={iconName} {...props} />
        </Suspense>
    );
};
