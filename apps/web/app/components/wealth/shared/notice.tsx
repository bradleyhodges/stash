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
                "border-kumo-line text-kumo-subtle flex items-start gap-2 border-l-2 pl-4 text-sm leading-6",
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
