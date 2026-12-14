"use client";

import { IconSquare } from "@tabler/icons-react";
import * as React from "react";
import { lazy, Suspense } from "react";

const IconTabler = lazy(() =>
    import("../icons/icon-tabler").then((mod) => ({
        default: mod.IconTabler,
    })),
);

export function IconPlaceholder({
    ...props
}: {
    tabler: string;
} & React.ComponentProps<"svg">) {
    const [mounted, setMounted] = React.useState(false);

    React.useEffect(() => {
        setMounted(true);
    }, []);

    const iconName = props.tabler;
    if (!iconName || !mounted) return null;

    return (
        <Suspense
            key={`tabler-${iconName}`}
            fallback={<IconSquare {...props} />}
        >
            <IconTabler name={iconName} {...props} />
        </Suspense>
    );
}
