import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps, ReactNode } from "react";

export function EmptyState({
    title,
    description,
    action,
    className,
    ...props
}: Omit<ComponentProps<"div">, "title"> & {
    title: ReactNode;
    description: ReactNode;
    action?: ReactNode;
}) {
    return (
        <div
            className={cn(
                "flex min-h-48 flex-col items-center justify-center gap-3 bg-kumo-tint/40 px-6 py-10 text-center",
                className,
            )}
            {...props}
        >
            <h3 className="font-medium">{title}</h3>
            <p className="max-w-md text-kumo-subtle text-sm leading-6">
                {description}
            </p>
            {action}
        </div>
    );
}
