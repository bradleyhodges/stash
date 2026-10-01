import { cn } from "@repo/design-system/lib/utils";
import * as React from "react";

function AlertDescription({
    className,
    ...props
}: React.ComponentProps<"div">) {
    return (
        <div
            data-slot="alert-description"
            className={cn(
                "text-muted-foreground col-start-2 grid justify-items-start gap-1 text-sm [&_p]:leading-relaxed",
                className,
            )}
            {...props}
        />
    );
}

export { AlertDescription };
