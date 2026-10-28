import { cn } from "@repo/design-system/lib/utils";
import Link from "next/link";
import type { ComponentProps } from "react";

export function TextLink({ className, ...props }: ComponentProps<typeof Link>) {
    return (
        <Link
            className={cn(
                "text-kumo-link focus-visible:outline-primary text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2",
                className,
            )}
            {...props}
        />
    );
}
