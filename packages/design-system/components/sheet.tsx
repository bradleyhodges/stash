"use client";
import type * as React from "react";

import { cn } from "../lib/utils";
import {
    SheetContent as BaseSheetContent,
    SheetTrigger as BaseSheetTrigger,
} from "./ui/sheet";

export {
    Sheet,
    SheetClose,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from "./ui/sheet";

export function SheetTrigger(
    props: React.ComponentProps<typeof BaseSheetTrigger>,
) {
    return <BaseSheetTrigger data-haptic="medium" {...props} />;
}

export function SheetContent({
    className,
    ...props
}: React.ComponentProps<typeof BaseSheetContent>) {
    return (
        <BaseSheetContent
            className={cn(
                "transition-[translate,opacity] ease-out data-[side=bottom]:data-ending-style:translate-y-full data-[side=bottom]:data-starting-style:translate-y-full data-[side=left]:data-ending-style:-translate-x-full data-[side=left]:data-starting-style:-translate-x-full data-[side=right]:data-ending-style:translate-x-full data-[side=right]:data-starting-style:translate-x-full data-[side=top]:data-ending-style:-translate-y-full data-[side=top]:data-starting-style:-translate-y-full motion-reduce:transition-none data-open:duration-240 data-closed:duration-160",
                className,
            )}
            {...props}
        />
    );
}
