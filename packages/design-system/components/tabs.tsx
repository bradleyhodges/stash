"use client";
import type * as React from "react";
import { TabsTrigger as BaseTabsTrigger } from "./ui/tabs";

export * from "./ui/tabs";

export function TabsTrigger(
    props: React.ComponentProps<typeof BaseTabsTrigger>,
) {
    return <BaseTabsTrigger data-haptic="selection" {...props} />;
}
