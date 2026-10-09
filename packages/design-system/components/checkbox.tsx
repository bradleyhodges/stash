"use client";
import type * as React from "react";
import { Checkbox as BaseCheckbox } from "./ui/checkbox";

export function Checkbox(props: React.ComponentProps<typeof BaseCheckbox>) {
    return <BaseCheckbox data-haptic="light" {...props} />;
}
