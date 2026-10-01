import { cn } from "../../utils/cn";
import { buttonVariants } from "../button/button.variants";
import { KUMO_INPUT_VARIANTS } from "../input/input";

/** Select variant definitions. */
const KUMO_SELECT_VARIANTS = {
    size: KUMO_INPUT_VARIANTS.size,
} as const;

export const KUMO_SELECT_DEFAULT_VARIANTS = {
    size: "base",
} as const;

// Derived types from KUMO_SELECT_VARIANTS
export type KumoSelectSize = keyof typeof KUMO_SELECT_VARIANTS.size;

export interface KumoSelectVariantsProps {
    /**
     * Size of the select trigger. Matches Input component sizes.
     * - `"xs"` - Extra small for compact UIs (h-5 / 20px)
     * - `"sm"` - Small for secondary fields (h-6.5 / 26px)
     * - `"base"` - Default size (h-9 / 36px)
     * - `"lg"` - Large for prominent fields (h-10 / 40px)
     * @default "base"
     */
    size?: KumoSelectSize;
}

export function selectVariants({
    size = KUMO_SELECT_DEFAULT_VARIANTS.size,
}: KumoSelectVariantsProps = {}) {
    return cn(
        buttonVariants({ size }),
        "justify-between font-normal",
        "*:in-focus:opacity-100 focus:opacity-100 focus:ring-kumo-focus/50 focus-visible:ring-inset",
    );
}
