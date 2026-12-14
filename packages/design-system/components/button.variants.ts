import { cn } from "../lib/utils";
import { resolveVariant } from "../lib/utils/resolve-variant";

/** Button variant definitions mapping shape, size, and variant names to their Tailwind classes. */
const KUMO_BUTTON_VARIANTS = {
    shape: {
        base: {
            classes: "",
            description: "Default rectangular button shape",
        },
        square: {
            classes: "items-center justify-center p-0",
            description: "Square button for icon-only actions",
        },
        circle: {
            classes: "items-center justify-center p-0 rounded-full",
            description: "Circular button for icon-only actions",
        },
    },
    size: {
        xs: {
            classes: "h-5 gap-1 rounded-xl px-1.5 text-xs",
            description: "Extra small button for compact UIs",
        },
        sm: {
            classes: "h-6.5 gap-1 rounded-xl px-2 text-xs",
            description: "Small button for secondary actions",
        },
        base: {
            classes: "h-9 gap-1.5 rounded-xl px-3 text-base",
            description: "Default button size",
        },
        lg: {
            classes: "h-10 gap-2 rounded-xl px-4 text-base",
            description: "Large button for primary CTAs",
        },
        icon: {
            classes: "size-9 gap-1.5 rounded-xl text-base",
            description: "Icon button size",
        },
        "icon-sm": {
            classes: "size-6.5 gap-1.5 rounded-xl text-xs",
            description: "Icon button size",
        },
    },
    compactSize: {
        xs: { classes: "size-3.5" },
        sm: { classes: "size-6.5" },
        base: { classes: "size-9" },
        lg: { classes: "size-10" },
    },
    variant: {
        primary: {
            classes:
                "bg-kumo-brand text-white hover:bg-kumo-brand-hover disabled:bg-kumo-brand/50 disabled:text-white",
            description: "High-emphasis button for primary actions",
        },
        secondary: {
            classes:
                "bg-kumo-base text-kumo-default ring not-disabled:hover:bg-kumo-tint disabled:bg-kumo-base/50 disabled:text-kumo-default/70 ring-kumo-hairline data-[state=open]:bg-kumo-base",
            description: "Default button style for most actions",
        },
        tertiary: {
            classes:
                "bg-white border border-primary text-primary ring ring-kumo-hairline hover:bg-primary/10 disabled:bg-kumo-base/50 disabled:text-kumo-default/70 disabled:hover:bg-primary/10 data-[state=open]:not-hover:bg-kumo-base",
            description: "Tertiary button style for complementary actions",
        },
        "tertiary-subtle": {
            classes:
                "bg-white border text-kumo-default hover:text-primary hover:ring-primary/40 ring ring-kumo-hairline hover:bg-primary/10 disabled:bg-kumo-base/50 disabled:text-kumo-default/70 disabled:hover:bg-primary/10 data-[state=open]:not-hover:bg-kumo-base",
            description: "Tertiary button style for complementary actions",
        },
        ghost: {
            classes:
                "text-kumo-default hover:bg-kumo-tint shadow-none bg-inherit",
            description: "Minimal button with no background",
        },
        destructive: {
            classes:
                "bg-kumo-danger text-white hover:bg-kumo-danger/70 disabled:text-white",
            description: "Danger button for destructive actions like delete",
        },
        "secondary-destructive": {
            classes:
                "bg-kumo-base text-kumo-danger ring not-disabled:hover:bg-red-50 not-disabled:hover:ring-red-600/10 disabled:bg-kumo-base/50 disabled:text-kumo-danger/70 ring-kumo-hairline data-[state=open]:bg-kumo-base",
            description:
                "Secondary button with destructive text for less prominent dangerous actions",
        },
        outline: {
            classes:
                "bg-transparent text-kumo-default ring ring-kumo-hairline hover:bg-kumo-tint",
            description: "Bordered button with transparent background",
        },
    },
} as const;

const KUMO_BUTTON_DEFAULT_VARIANTS = {
    shape: "base",
    size: "base",
    variant: "secondary",
} as const;

// Derived types from KUMO_BUTTON_VARIANTS
export type KumoButtonShape = keyof typeof KUMO_BUTTON_VARIANTS.shape;
export type KumoButtonSize = keyof typeof KUMO_BUTTON_VARIANTS.size;
export type KumoButtonVariant = keyof typeof KUMO_BUTTON_VARIANTS.variant;

export interface KumoButtonVariantsProps {
    /**
     * Button shape.
     * - `"base"` — Default rectangular button
     * - `"square"` — Square button for icon-only actions
     * - `"circle"` — Circular button for icon-only actions
     * @default "base"
     */
    shape?: KumoButtonShape;
    /**
     * Button size.
     * - `"xs"` — Extra small for compact UIs
     * - `"sm"` — Small for secondary actions
     * - `"base"` — Default size
     * - `"lg"` — Large for primary CTAs
     * - `"icon"` — Standard icon button
     * - `"icon-sm"` — Compact icon button
     * @default "base"
     */
    size?: KumoButtonSize;
    /**
     * Visual style of the button.
     * - `"primary"` — High-emphasis, brand-colored for primary actions
     * - `"secondary"` — Default style with border for most actions
     * - `"ghost"` — Minimal, no background for tertiary actions
     * - `"destructive"` — Danger button for destructive actions
     * - `"secondary-destructive"` — Secondary style with destructive text
     * - `"outline"` — Bordered with transparent background
     * @default "secondary"
     */
    variant?: KumoButtonVariant;
}

/** Resolve the shape, size, and state classes used by buttons and links. */
export const buttonVariants = ({
    variant = KUMO_BUTTON_DEFAULT_VARIANTS.variant,
    size = KUMO_BUTTON_DEFAULT_VARIANTS.size,
    shape = KUMO_BUTTON_DEFAULT_VARIANTS.shape,
}: KumoButtonVariantsProps = {}): string => {
    // Icon sizes already set both dimensions, including on square and circle buttons
    const needsCompactSize =
        (shape === "square" || shape === "circle") &&
        size !== "icon" &&
        size !== "icon-sm";

    return cn(
        // Apply shared layout and focus styles before the selected variants
        "group flex w-max shrink-0 items-center font-medium select-none",
        "border-0 shadow-xs",
        "focus:ring-kumo-focus/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-kumo-brand",
        "cursor-pointer",
        "disabled:cursor-not-allowed disabled:text-kumo-subtle",
        resolveVariant(
            KUMO_BUTTON_VARIANTS.variant,
            variant,
            KUMO_BUTTON_DEFAULT_VARIANTS.variant,
        ).classes,
        resolveVariant(
            KUMO_BUTTON_VARIANTS.size,
            size,
            KUMO_BUTTON_DEFAULT_VARIANTS.size,
        ).classes,
        resolveVariant(
            KUMO_BUTTON_VARIANTS.shape,
            shape,
            KUMO_BUTTON_DEFAULT_VARIANTS.shape,
        ).classes,
        needsCompactSize &&
            resolveVariant(
                KUMO_BUTTON_VARIANTS.compactSize,
                size,
                KUMO_BUTTON_DEFAULT_VARIANTS.size,
            ).classes,
    );
};
