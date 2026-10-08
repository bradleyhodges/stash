import { cn } from "@repo/design-system/lib/utils";
import { Slot } from "radix-ui";
import * as React from "react";
import { type ButtonVariantProps, buttonVariants } from "./button.variants";

const defaultButtonHapticByVariant: Record<
    NonNullable<ButtonVariantProps["variant"]>,
    string | undefined
> = {
    default: "medium",
    destructive: "medium",
    outline: "light",
    secondary: "light",
    tertiary: "light",
    ghost: "light",
    link: undefined,
    shy: "light",
};

type ButtonProps = React.ComponentProps<"button"> &
    ButtonVariantProps & {
        asChild?: boolean;
        "data-haptic"?: string;
    };

function Button({
    className,
    variant = "default",
    size = "default",
    asChild = false,
    ...props
}: ButtonProps) {
    const Comp = asChild ? Slot.Root : "button";
    const resolvedHaptic =
        props["data-haptic"] ??
        (variant ? defaultButtonHapticByVariant[variant] : undefined);

    return (
        <Comp
            data-slot="button"
            data-variant={variant}
            data-size={size}
            data-haptic={resolvedHaptic}
            className={cn(buttonVariants({ variant, size }), className)}
            {...props}
        />
    );
}

export { Button };
