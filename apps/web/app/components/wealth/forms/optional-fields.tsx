"use client";

import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { cn } from "@repo/design-system/lib/utils";
import { IconChevronDown } from "@tabler/icons-react";
import { type ReactNode, useState } from "react";
import { flushSync } from "react-dom";
import motionStyles from "./form-motion.module.css";

/** Keep optional inputs mounted and reveal them before validation moves focus. */
export function OptionalFields({
    title,
    description,
    children,
    className,
    triggerClassName,
    contentClassName,
}: {
    title: string;
    description?: string;
    children: ReactNode;
    className?: string;
    triggerClassName?: string;
    contentClassName?: string;
}) {
    const [open, setOpen] = useState(false);

    return (
        <Collapsible
            open={open}
            onOpenChange={setOpen}
            onInvalidCapture={() => flushSync(() => setOpen(true))}
            className={cn(
                motionStyles.disclosure,
                "group border-kumo-line rounded-lg border",
                className,
            )}
        >
            <CollapsibleTrigger
                className={cn(
                    "focus-visible:outline-primary flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-2 [&::-webkit-details-marker]:hidden",
                    triggerClassName,
                )}
            >
                <span>
                    <span className="block text-base font-medium">{title}</span>
                    {description && (
                        <span className="text-kumo-subtle mt-1 block text-sm leading-5">
                            {description}
                        </span>
                    )}
                </span>

                <IconChevronDown
                    className="text-kumo-subtle size-4 shrink-0 group-data-open:rotate-180"
                    aria-hidden="true"
                />
            </CollapsibleTrigger>

            <CollapsibleContent
                keepMounted
                className={cn(
                    "border-kumo-line space-y-4 border-t p-4",
                    contentClassName,
                )}
            >
                {children}
            </CollapsibleContent>
        </Collapsible>
    );
}
