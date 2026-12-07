import { cn } from "@repo/design-system/lib/utils";
import type React from "react";
import { Badge as BaseBadge } from "./ui/badge";
import { badgeVariants } from "./ui/badge.base-variants";

/** Apply the Stash palette to the underlying badge variants. */
export const Badge = ({
    className,
    variant = "default",
    ...props
}: React.ComponentProps<typeof BaseBadge>): React.ReactElement => {
    return (
        <BaseBadge
            className={cn(
                badgeVariants({ variant }),
                variant === "ghost" && "bg-kumo-line! text-gray-800!",
                variant === "destructive" && "text-red-700!",
                variant === "outline" &&
                    "border border-kumo-line bg-white! dark:bg-slate-900!",
                className,
            )}
            {...props}
        />
    );
};

export { badgeVariants } from "./ui/badge.base-variants";
