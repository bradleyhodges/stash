"use client";

import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { IconChevronDown } from "@tabler/icons-react";
import { type ReactNode, useState } from "react";
import { flushSync } from "react-dom";
import motionStyles from "../form-motion.module.css";

/** Keep optional inputs mounted and reveal them before validation moves focus. */
export function OptionalFields({
    title,
    description,
    children,
}: {
    title: string;
    description?: string;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    return (
        <Collapsible
            open={open}
            onOpenChange={setOpen}
            onInvalidCapture={() => flushSync(() => setOpen(true))}
            className={`${motionStyles.disclosure} group rounded-lg border border-kumo-line`}
        >
            <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                <span>
                    <span className="block font-medium text-base">{title}</span>
                    {description && (
                        <span className="mt-1 block text-kumo-subtle text-sm leading-5">
                            {description}
                        </span>
                    )}
                </span>
                <IconChevronDown
                    className="size-4 shrink-0 text-kumo-subtle group-data-open:rotate-180"
                    aria-hidden="true"
                />
            </CollapsibleTrigger>
            <CollapsibleContent
                keepMounted
                className="space-y-4 border-kumo-line border-t p-4"
            >
                {children}
            </CollapsibleContent>
        </Collapsible>
    );
}
