/** Popover side variant definitions mapping positions to their Tailwind classes. */
export const KUMO_POPOVER_VARIANTS = {
    side: {
        top: {
            classes: "",
            description: "Popover appears above the trigger",
        },
        bottom: {
            classes: "",
            description: "Popover appears below the trigger",
        },
        left: {
            classes: "",
            description: "Popover appears to the left of the trigger",
        },
        right: {
            classes: "",
            description: "Popover appears to the right of the trigger",
        },
    },
} as const;

export const KUMO_POPOVER_DEFAULT_VARIANTS = {
    side: "bottom",
} as const;

export type KumoPopoverSide = keyof typeof KUMO_POPOVER_VARIANTS.side;

export interface KumoPopoverVariantsProps {
    /**
     * Which side of the trigger the popover appears on.
     * - `"top"` - Above the trigger
     * - `"bottom"` - Below the trigger
     * - `"left"` - Left of the trigger
     * - `"right"` - Right of the trigger
     * @default "bottom"
     */
    side?: KumoPopoverSide;
}
