import { cn } from "@repo/design-system/lib/utils";
import Link from "next/link";
import type { ComponentProps, JSX } from "react";

export const TextLink = ({
    className,
    ...props
}: ComponentProps<typeof Link>): JSX.Element => (
    <Link
        className={cn(
            "text-sm font-medium text-kumo-link underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary",
            className,
        )}
        {...props}
    />
);
