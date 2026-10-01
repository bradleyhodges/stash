import { cn } from "../../utils/cn";

export interface KumoFieldVariantsProps {
    /**
     * When true, places the control (checkbox/switch) before the label visually.
     * When false (default), places the label before the control.
     * Used to support different layout patterns (e.g., iOS-style toggles on the right).
     */
    controlFirst?: boolean;
}

export function fieldVariants({
    controlFirst = false,
}: KumoFieldVariantsProps = {}) {
    return cn(
        // Base styles - vertical layout (default)
        "grid gap-2",

        // Horizontal layout for checkbox and switch
        // Default: Grid auto-reverses in RTL (desired)
        "has-[input[type=checkbox]]:grid-cols-[auto_1fr] has-[input[type=checkbox]]:items-center",
        "has-[[role=switch]]:grid-cols-[auto_1fr] has-[[role=switch]]:items-center",

        // Control first: use flexbox with row-reverse to flip visual order without affecting text direction.
        controlFirst && [
            "has-[input[type=checkbox]]:flex has-[input[type=checkbox]]:flex-row-reverse has-[input[type=checkbox]]:flex-wrap has-[input[type=checkbox]]:items-center",
            "has-[[role=switch]]:flex has-[[role=switch]]:flex-row-reverse has-[[role=switch]]:flex-wrap has-[[role=switch]]:items-center",
            "[&>label]:flex-1",
        ],
    );
}
