"use client";
import type * as React from "react";
import { Toggle as BaseToggle } from "./ui/toggle";

export * from "./ui/toggle";

export function Toggle(props: React.ComponentProps<typeof BaseToggle>) {
    return <BaseToggle data-haptic="selection" {...props} />;
}
