import { cn } from "../../utils/cn";

/** Label variant definitions (currently empty, reserved for future additions). */
export const KUMO_LABEL_VARIANTS = {
    // Label currently has no variant options but structure is ready for future additions
} as const;

export const KUMO_LABEL_DEFAULT_VARIANTS = {} as const;

// Derived types from KUMO_LABEL_VARIANTS
export type KumoLabelVariantsProps = Record<never, never>;

export function labelVariants(_props: KumoLabelVariantsProps = {}) {
    return cn(
        // Base styles - when used standalone, apply text styling
        // When used inside Field, the parent FieldBase.Label provides these styles
        "m-0 font-medium text-base text-kumo-default",
    );
}

export function labelContentVariants() {
    return cn(
        // Content wrapper styles - always applied
        "inline-flex items-center gap-1",
    );
}
