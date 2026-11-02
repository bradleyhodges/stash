"use client";
import type * as React from "react";

import { Slider as BaseSlider } from "./ui/slider";

/** Normalize scalar values because the supplied shadcn template counts array thumbs. */
export function Slider({
    value,
    defaultValue,
    ...props
}: React.ComponentProps<typeof BaseSlider>) {
    return (
        <BaseSlider
            data-haptic="selection"
            value={typeof value === "number" ? [value] : value}
            defaultValue={
                typeof defaultValue === "number" ? [defaultValue] : defaultValue
            }
            {...props}
            onValueChange={(next, details) =>
                props.onValueChange?.(
                    typeof value === "number" ||
                        (value === undefined &&
                            typeof defaultValue === "number")
                        ? Array.isArray(next)
                            ? next[0]
                            : next
                        : next,
                    details,
                )
            }
            onValueCommitted={(next, details) =>
                props.onValueCommitted?.(
                    typeof value === "number" ||
                        (value === undefined &&
                            typeof defaultValue === "number")
                        ? Array.isArray(next)
                            ? next[0]
                            : next
                        : next,
                    details,
                )
            }
        />
    );
}
