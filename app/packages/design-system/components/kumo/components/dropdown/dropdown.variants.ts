import { cn } from "../../utils/cn";
import { resolveVariant } from "../../utils/resolve-variant";

/** Dropdown item variant definitions (default and danger styles). */
const KUMO_DROPDOWN_VARIANTS = {
    variant: {
        default: {
            classes: "",
            description: "Default dropdown item appearance",
        },
        danger: {
            classes:
                "text-kumo-danger data-highlighted:bg-kumo-danger/5 data-highlighted:text-kumo-danger",
            description: "Destructive action item",
        },
    },
} as const;

const KUMO_DROPDOWN_DEFAULT_VARIANTS = {
    variant: "default",
} as const;

export type KumoDropdownVariant = keyof typeof KUMO_DROPDOWN_VARIANTS.variant;

export interface KumoDropdownVariantsProps {
    /**
     * Visual style of the dropdown item.
     * - `"default"` - Standard item appearance
     * - `"danger"` - Destructive action with red text
     * @default "default"
     */
    variant?: KumoDropdownVariant;
}

export function dropdownVariants({
    variant = KUMO_DROPDOWN_DEFAULT_VARIANTS.variant,
}: KumoDropdownVariantsProps = {}) {
    return cn(
        resolveVariant(
            KUMO_DROPDOWN_VARIANTS.variant,
            variant,
            KUMO_DROPDOWN_DEFAULT_VARIANTS.variant,
        ).classes,
    );
}
