import type { ReactNode } from "react";

import { cn } from "../../utils/cn";
import type { KumoBadgeVariant } from "./badge.variants";
import { badgeVariants, KUMO_BADGE_DEFAULT_VARIANTS } from "./badge.variants";

/**
 * Badge component props.
 *
 * @example
 * ```tsx
 * <Badge variant="green">Active</Badge>
 * <Badge variant="red">Error</Badge>
 * <Badge variant="neutral">Inactive</Badge>
 * ```
 */
export interface BadgeProps {
    /**
     * Color variant of the badge.
     * Recommended semantic variants:
     * - `"primary"` — Primary badge
     * - `"secondary"` — Secondary badge
     * - `"error"` — Error badge
     * - `"warning"` — Warning badge
     * - `"success"` — Success badge
     * - `"info"` — Info badge
     *
     * Additional token variants:
     * - `"red"`, `"orange"`, `"green"`, `"teal"`, `"blue"`, `"purple"`, `"neutral"`
     * - `"teal-subtle"`, `"neutral-subtle"`
     * - `"inverted"`
     * - `"outline"` — Bordered badge with transparent background
     * - `"beta"` — Dashed-border badge for beta/experimental features
     * @default "secondary"
     */
    variant?: KumoBadgeVariant;
    /** Additional CSS classes merged via `cn()`. */
    className?: string;
    /** Content rendered inside the badge. */
    children: ReactNode;
}

/**
 * Small status label for categorizing or highlighting content.
 *
 * @example
 * ```tsx
 * <Badge variant="green">Active</Badge>
 * ```
 */
export function Badge({
    variant = KUMO_BADGE_DEFAULT_VARIANTS.variant,
    className,
    children,
}: BadgeProps) {
    return (
        <span className={cn(badgeVariants({ variant }), className)}>
            {children}
        </span>
    );
}
