import { Button as ButtonPrimitive } from "@base-ui/react/button";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type { ReactElement } from "react";
import { buttonVariants } from "./button.base-variants";

export { buttonVariants } from "./button.base-variants";

/** Preserves Base UI element composition for controls that render buttons or anchors. */
export const Button = ({
    className,
    variant = "default",
    size = "default",
    ...props
}: ButtonPrimitive.Props &
    VariantProps<typeof buttonVariants>): ReactElement => {
    return (
        <ButtonPrimitive
            data-slot="button"
            className={cn(buttonVariants({ variant, size, className }))}
            {...props}
        />
    );
};
