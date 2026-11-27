import { cn } from "cn";
import type React from "react";

import { Badge as BaseBadge, badgeVariants } from "./ui/badge";

export * from "./ui/badge";

export function Badge({
    className,
    variant = "default",
    ...props
}: React.ComponentProps<typeof BaseBadge>) {
    return (
        <BaseBadge
            className={cn(
                badgeVariants({ variant }),
                variant === "ghost" && "bg-kumo-line! text-gray-800!",
                variant === "destructive" && "text-red-700!",
                variant === "outline" &&
                    "border-kumo-line border bg-white! dark:bg-slate-900!",
                className,
            )}
            {...props}
        />
    );
}
