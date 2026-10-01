import { cn } from "@repo/design-system/lib/utils";
import { Slot } from "radix-ui";
import * as React from "react";
import { type BadgeVariantProps, badgeVariants } from "./badge.variants";

function Badge({
    className,
    variant = "default",
    asChild = false,
    ...props
}: React.ComponentProps<"span"> & BadgeVariantProps & { asChild?: boolean }) {
    const Comp = asChild ? Slot.Root : "span";

    return (
        <Comp
            data-slot="badge"
            data-variant={variant}
            className={cn(badgeVariants({ variant }), className)}
            {...props}
        />
    );
}

export { Badge };
