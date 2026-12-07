import { badgeVariants } from "@repo/design-system/components/badge";
import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps } from "react";

export function Status({
    children,
    tone = "neutral",
    className,
    ...props
}: ComponentProps<"span"> & { tone?: "neutral" | "good" | "warning" }) {
    return (
        <span
            data-slot="badge"
            data-variant="default"
            className={cn(
                badgeVariants(),
                "flex items-center gap-1.5 border",
                tone === "good"
                    ? "border-green-200/50 bg-green-50 text-green-700 dark:border-green-900/40 dark:bg-green-950 dark:text-green-300"
                    : tone === "warning"
                      ? "border-amber-200/50 bg-amber-50 text-amber-700 dark:border-amber-900/40 dark:bg-amber-900/30 dark:text-amber-400"
                      : "bg-kumo-tint/60 text-kumo-subtle border-kumo-line/50",
                className,
            )}
            {...props}
        >
            <span aria-hidden="true" className="relative flex size-1.5">
                <span
                    className={cn(
                        "relative inline-flex size-1.5 rounded-full",
                        tone === "good"
                            ? "bg-green-500"
                            : tone === "warning"
                              ? "bg-amber-500"
                              : "bg-primary",
                    )}
                />
            </span>
            <span className="text-xs leading-none font-medium">{children}</span>
        </span>
    );
}
