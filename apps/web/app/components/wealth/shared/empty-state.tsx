import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps, JSX, ReactNode } from "react";

export const EmptyState = ({
    title,
    description,
    action,
    className,
    ...props
}: Omit<ComponentProps<"div">, "title"> & {
    title: ReactNode;
    description: ReactNode;
    action?: ReactNode;
}): JSX.Element => (
    <div
        className={cn(
            "flex min-h-48 flex-col items-center justify-center gap-3 bg-kumo-tint/40 px-6 py-10 text-center",
            className,
        )}
        {...props}
    >
        <h3 className="font-medium">{title}</h3>

        <p className="max-w-md text-sm leading-6 text-kumo-subtle">
            {description}
        </p>

        {action}
    </div>
);
