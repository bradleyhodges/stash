"use client";

import { Input } from "@repo/design-system/components/input";
import { cn } from "@repo/design-system/lib/utils";
import * as React from "react";

function InputGroupInput({
    className,
    ...props
}: React.ComponentProps<"input">) {
    return (
        <Input
            data-slot="input-group-control"
            className={cn(
                "keeper-ignore flex-1 rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent",
                className,
            )}
            data-1p-ignore
            data-bwignore="true"
            autoComplete="off"
            {...props}
        />
    );
}

export { InputGroupInput };
