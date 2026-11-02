import type * as React from "react";

import { cn } from "../lib/utils";
import { Textarea as BaseTextarea } from "./ui/textarea";

export function Textarea({
    className,
    ...props
}: React.ComponentProps<typeof BaseTextarea>) {
    return (
        <BaseTextarea
            className={cn("text-[16px] md:text-sm", className)}
            {...props}
        />
    );
}
