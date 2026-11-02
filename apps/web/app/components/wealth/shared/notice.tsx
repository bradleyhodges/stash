import { cn } from "@repo/design-system/lib/utils";
import { IconAlertCircle } from "@tabler/icons-react";
import type { ComponentProps } from "react";

export function Notice({
    children,
    className,
    ...props
}: ComponentProps<"div">) {
    return (
        <div
            className={cn(
                "flex items-start gap-2 border-l-2 border-kumo-line pl-4 text-sm leading-6 text-kumo-subtle",
                className,
            )}
            {...props}
        >
            <IconAlertCircle
                className="mt-1 size-4 shrink-0"
                aria-hidden="true"
            />
            <div>{children}</div>
        </div>
    );
}
