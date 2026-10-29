"use client";
import type * as React from "react";

import { RadioGroupItem as BaseRadioGroupItem } from "./ui/radio-group";

export { RadioGroup } from "./ui/radio-group";

export function RadioGroupItem(
    props: React.ComponentProps<typeof BaseRadioGroupItem>,
) {
    return <BaseRadioGroupItem data-haptic="selection" {...props} />;
}
