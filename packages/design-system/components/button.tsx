import type * as React from "react";

import { cn } from "../lib/utils";
import { Button as BaseButton } from "./ui/button";

export { buttonVariants } from "./ui/button";

export type ButtonProps = React.ComponentProps<typeof BaseButton> & {
    "data-haptic"?: string;
    /** Keep the control still when scaling would interfere with its content. */
    static?: boolean;
};

/** Application feedback belongs here so the shadcn source stays replaceable. */
export function Button({
    className,
    variant = "default",
    size = "default",
    static: isStatic = false,
    ...props
}: ButtonProps) {
    const haptic =
        variant === "link"
            ? undefined
            : variant === "default" || variant === "destructive"
              ? "medium"
              : "light";

    return (
        <BaseButton
            variant={variant}
            size={size}
            data-variant={variant}
            data-size={size}
            data-app-button=""
            data-haptic={haptic}
            className={cn(
                "rounded-lg font-semibold transition-[color,background-color,border-color,box-shadow,scale] duration-150 ease-out active:not-aria-[haspopup]:translate-y-0 motion-reduce:transition-none",
                !isStatic &&
                    variant !== "link" &&
                    "motion-safe:enabled:active:scale-[0.96]",
                className,
            )}
            {...props}
        />
    );
}
