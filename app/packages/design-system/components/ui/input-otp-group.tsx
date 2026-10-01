"use client";

import { cn } from "@repo/design-system/lib/utils";
import * as React from "react";

function InputOTPGroup({ className, ...props }: React.ComponentProps<"div">) {
    return (
        <div
            data-slot="input-otp-group"
            className={cn("flex items-center", className)}
            {...props}
        />
    );
}

export { InputOTPGroup };
