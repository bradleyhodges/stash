import { cn } from "../../utils/cn";
import { resolveVariant } from "../../utils/resolve-variant";

/** Dialog size variant definitions mapping sizes to their minimum widths. */
const KUMO_DIALOG_VARIANTS = {
    size: {
        base: {
            classes: "sm:min-w-96",
            description: "Default dialog width",
        },
        sm: {
            classes: "min-w-72",
            description: "Small dialog for simple confirmations",
        },
        lg: {
            classes: "min-w-[32rem]",
            description: "Large dialog for complex content",
        },
        xl: {
            classes: "min-w-[48rem]",
            description: "Extra large dialog for detailed views",
        },
    },
    role: {
        dialog: {
            classes: "",
            description: "Standard dialog for general-purpose modals",
        },
        alertdialog: {
            classes: "",
            description:
                "Alert dialog for confirmation flows requiring explicit user acknowledgment",
        },
    },
} as const;

export const KUMO_DIALOG_DEFAULT_VARIANTS = {
    size: "base",
    role: "dialog",
} as const;

export type KumoDialogSize = keyof typeof KUMO_DIALOG_VARIANTS.size;
export type KumoDialogRole = keyof typeof KUMO_DIALOG_VARIANTS.role;

export interface KumoDialogVariantsProps {
    /**
     * Dialog width.
     * - `"sm"` - Small (min 288px) for simple confirmations
     * - `"base"` - Default (min 384px)
     * - `"lg"` - Large (min 512px) for complex content
     * - `"xl"` - Extra large (min 768px) for detailed views
     * @default "base"
     */
    size?: KumoDialogSize;
}

export function dialogVariants({
    size = KUMO_DIALOG_DEFAULT_VARIANTS.size,
}: KumoDialogVariantsProps = {}) {
    return cn(
        // Base styles
        "bg-kumo-base text-kumo-default shadow-m ring-kumo-line fixed top-1/2 left-1/2 w-full max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl ring duration-150 data-ending-style:scale-90 data-ending-style:opacity-0 data-starting-style:scale-90 data-starting-style:opacity-0 sm:w-auto sm:max-w-[calc(100vw-3rem)]",
        // Apply size from KUMO_DIALOG_VARIANTS
        resolveVariant(
            KUMO_DIALOG_VARIANTS.size,
            size,
            KUMO_DIALOG_DEFAULT_VARIANTS.size,
        ).classes,
    );
}
