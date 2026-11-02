"use client";
import type * as React from "react";

import { ToggleGroupItem as BaseToggleGroupItem } from "./ui/toggle-group";

export { ToggleGroup } from "./ui/toggle-group";

export function ToggleGroupItem(
    props: React.ComponentProps<typeof BaseToggleGroupItem>,
) {
    return <BaseToggleGroupItem data-haptic="selection" {...props} />;
}
