import type * as React from "react";
import { cn } from "../lib/utils";
import { Button as BaseButton } from "./ui/button";

export { buttonVariants } from "./ui/button";

export type ButtonProps = React.ComponentProps<typeof BaseButton> & {
    "data-haptic"?: string;
};

/** Application feedback belongs here so the shadcn source stays replaceable. */
export function Button({
    className,
    variant = "default",
    size = "default",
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
            data-haptic={haptic}
            className={cn(
                "rounded-lg font-semibold transition-all active:not-aria-[haspopup]:translate-y-0 motion-safe:active:scale-[0.98] motion-reduce:transition-none",
                className,
            )}
            {...props}
        />
    );
}
