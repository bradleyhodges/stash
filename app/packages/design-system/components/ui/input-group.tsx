"use client";

import { cn } from "@repo/design-system/lib/utils";
import * as React from "react";
import { InputGroupAddon } from "./input-group-addon";
import { InputGroupButton } from "./input-group-button";
import { InputGroupInput } from "./input-group-input";
import { InputGroupText } from "./input-group-text";
import { InputGroupTextarea } from "./input-group-textarea";

function InputGroup({ className, ...props }: React.ComponentProps<"fieldset">) {
    return (
        <fieldset
            data-slot="input-group"
            className={cn(
                "group/input-group border-input dark:bg-input/30 relative flex w-full items-center rounded-md border shadow-xs transition-[color,box-shadow] outline-none",
                "h-9 min-w-0 p-0 has-[>textarea]:h-auto",

                // Variants based on alignment.
                "has-[>[data-align=inline-start]]:[&>input]:pl-2",
                "has-[>[data-align=inline-end]]:[&>input]:pr-2",
                "has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>[data-align=block-start]]:[&>input]:pb-3",
                "has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-end]]:[&>input]:pt-3",

                // Focus state.
                "has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:ring-ring/50 has-[[data-slot=input-group-control]:focus-visible]:ring-[3px]",

                // Error state.
                "has-[[data-slot][aria-invalid=true]]:border-destructive has-[[data-slot][aria-invalid=true]]:ring-destructive/20 dark:has-[[data-slot][aria-invalid=true]]:ring-destructive/40",

                className,
            )}
            {...props}
        />
    );
}

export {
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput,
    InputGroupText,
    InputGroupTextarea,
};
