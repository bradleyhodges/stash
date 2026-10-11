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
                "flex items-center gap-1.5",
                tone === "good"
                    ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300"
                    : tone === "warning"
                      ? "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                      : "bg-kumo-tint/60 text-kumo-subtle",
                className,
            )}
            {...props}
        >
            <span className="relative flex size-1.5">
                <span
                    className={cn(
                        "absolute inline-flex h-full w-full animate-ping rounded-full opacity-75",
                        tone === "good"
                            ? "bg-green-400"
                            : tone === "warning"
                              ? "bg-amber-400"
                              : "bg-primary",
                    )}
                />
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
            <span className="font-medium text-xs leading-none">{children}</span>
        </span>
    );
}
