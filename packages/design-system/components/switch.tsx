"use client";
import type * as React from "react";
import { Switch as BaseSwitch } from "./ui/switch";

export function Switch(props: React.ComponentProps<typeof BaseSwitch>) {
    return <BaseSwitch data-haptic="light" {...props} />;
}
